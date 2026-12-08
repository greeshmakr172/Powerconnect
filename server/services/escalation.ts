import crypto from 'crypto';
import { db } from '../db.ts';

export const SLA_HOURS = 48;
export const SLA_DURATION_MS = SLA_HOURS * 60 * 60 * 1000;
export const APPROACHING_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const SCHEDULER_INTERVAL_MS = 30 * 1000;

let schedulerHandle: ReturnType<typeof setInterval> | null = null;
let isSweeping = false;

export function calculateEscalationDeadline(reportedAtIso: string): string {
  const baseMs = new Date(reportedAtIso).getTime();
  const safeBaseMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBaseMs + SLA_DURATION_MS).toISOString();
}

export function computeEscalatedPriority(currentPriority: string): 'high' | 'critical' {
  if (currentPriority === 'critical' || currentPriority === 'high') {
    return 'critical';
  }
  return 'high';
}

function formatDurationShort(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  return `${hours}h ${mins}m`;
}

export function runEscalationSweep(): { escalatedCount: number; approachingCount: number } {
  if (isSweeping) {
    return { escalatedCount: 0, approachingCount: 0 };
  }
  isSweeping = true;

  let escalatedCount = 0;
  let approachingCount = 0;

  try {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const unresolved = db
      .prepare(
        `SELECT c.id, c.complaint_code, c.resident_id, c.title, c.locality, c.status,
                c.priority, c.reported_at, c.escalation_deadline, c.escalation_status,
                c.assigned_technician_id, c.assigned_authority, c.approaching_notified_at,
                c.escalation_notified_at, c.sla_cycle,
                res.full_name as resident_name, res.email as resident_email, res.phone as resident_phone,
                tech.full_name as technician_name
         FROM complaints c
         JOIN users res ON res.id = c.resident_id
         LEFT JOIN users tech ON tech.id = c.assigned_technician_id
         WHERE c.status NOT IN ('resolved', 'rejected')`
      )
      .all() as Array<{
      id: string;
      complaint_code: string;
      resident_id: string;
      title: string;
      locality: string;
      status: string;
      priority: string;
      reported_at: string;
      escalation_deadline: string | null;
      escalation_status: string;
      assigned_technician_id: string | null;
      assigned_authority: string | null;
      approaching_notified_at: string | null;
      escalation_notified_at: string | null;
      sla_cycle: number;
      resident_name: string;
      resident_email: string;
      resident_phone: string;
      technician_name: string | null;
    }>;

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
      .all() as Array<{ id: string }>;

    const seniorAuthorities = db
      .prepare("SELECT id, full_name FROM users WHERE role = 'senior_authority' AND is_active = 1")
      .all() as Array<{ id: string; full_name: string }>;

    const primaryAuthority = seniorAuthorities[0] || null;

    db.transaction(() => {
      for (const cmp of unresolved) {
        const deadlineIso = cmp.escalation_deadline || calculateEscalationDeadline(cmp.reported_at);
        const deadlineMs = new Date(deadlineIso).getTime();
        if (!Number.isFinite(deadlineMs)) continue;

        const remainingMs = deadlineMs - nowMs;

        // 1. Overdue (>= 48 hours elapsed) -> Automatic Escalation (once per cycle)
        if (remainingMs <= 0 && cmp.escalation_status !== 'escalated') {
          const existingCycleHistory = db
            .prepare(
              'SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?'
            )
            .get(cmp.id, cmp.sla_cycle) as { id: string } | undefined;

          const newPriority = computeEscalatedPriority(cmp.priority);
          const reason =
            'Automatic 48-hour SLA escalation: Complaint remained unresolved past the 48-hour deadline.';
          const authorityId = cmp.assigned_authority || primaryAuthority?.id || null;
          const authorityName = primaryAuthority?.full_name || '';

          db.prepare(
            `UPDATE complaints
             SET escalation_deadline = ?,
                 escalation_status = 'escalated',
                 escalated_at = ?,
                 escalation_reason = ?,
                 priority = ?,
                 escalated_priority_before = ?,
                 assigned_authority = COALESCE(assigned_authority, ?),
                 escalation_notified_at = COALESCE(escalation_notified_at, ?),
                 updated_at = ?
             WHERE id = ? AND status NOT IN ('resolved', 'rejected')`
          ).run(
            deadlineIso,
            nowIso,
            reason,
            newPriority,
            cmp.priority,
            authorityId,
            nowIso,
            nowIso,
            cmp.id
          );

          if (!existingCycleHistory) {
            const histId = crypto.randomUUID();
            db.prepare(
              `INSERT INTO escalation_history (
                id, complaint_id, complaint_code, cycle_number, resident_id, resident_name,
                resident_email, resident_phone, locality, reported_at,
                assigned_technician_id, assigned_technician_name, escalation_deadline,
                escalated_at, escalation_reason, previous_priority, escalated_priority,
                assigned_authority_id, assigned_authority_name, authority_remarks,
                resolution_timestamp, current_status, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', NULL, ?, ?, ?)`
            ).run(
              histId,
              cmp.id,
              cmp.complaint_code,
              cmp.sla_cycle,
              cmp.resident_id,
              cmp.resident_name,
              cmp.resident_email || '',
              cmp.resident_phone || '',
              cmp.locality,
              cmp.reported_at,
              cmp.assigned_technician_id,
              cmp.technician_name || 'Unassigned',
              deadlineIso,
              nowIso,
              reason,
              cmp.priority,
              newPriority,
              authorityId,
              authorityName,
              cmp.status,
              nowIso,
              nowIso
            );

            const systemActorId = admins[0]?.id || cmp.resident_id;
            db.prepare(
              `INSERT INTO escalation_actions (
                id, escalation_history_id, complaint_id, actor_id, actor_name,
                actor_role, action_type, details, created_at
              ) VALUES (?, ?, ?, ?, 'System SLA Scheduler', 'system', 'auto_escalated', ?, ?)`
            ).run(
              crypto.randomUUID(),
              histId,
              cmp.id,
              systemActorId,
              `Auto-escalated at ${nowIso}. Priority raised from ${cmp.priority} to ${newPriority}.`,
              nowIso
            );

            db.prepare(
              `INSERT INTO status_history (
                id, complaint_id, previous_status, new_status, changed_by,
                changed_by_name, changed_by_role, notes, created_at
              ) VALUES (?, ?, ?, ?, ?, '48h SLA Scheduler', 'system', ?, ?)`
            ).run(
              crypto.randomUUID(),
              cmp.id,
              cmp.status,
              cmp.status,
              systemActorId,
              `Automatic 48-hour SLA escalation triggered. Priority elevated from ${cmp.priority.toUpperCase()} to ${newPriority.toUpperCase()}.`,
              nowIso
            );
          }

          // Prevent duplicate escalation notifications
          if (!cmp.escalation_notified_at) {
            for (const admin of admins) {
              db.prepare(
                `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
                 VALUES (?, ?, ?, ?, 'sla_escalated', '/admin/escalations', 0, ?)`
              ).run(
                crypto.randomUUID(),
                admin.id,
                `48h Escalation: ${cmp.complaint_code}`,
                `Complaint ${cmp.complaint_code} in ${cmp.locality} crossed the 48-hour deadline at ${new Date(
                  nowIso
                ).toLocaleString()} and was escalated to Senior Authority (Priority: ${newPriority.toUpperCase()}).`,
                nowIso
              );
            }

            for (const sa of seniorAuthorities) {
              db.prepare(
                `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
                 VALUES (?, ?, ?, ?, 'authority_escalation', '/senior/escalations', 0, ?)`
              ).run(
                crypto.randomUUID(),
                sa.id,
                `Escalated to Authority: ${cmp.complaint_code}`,
                `Complaint ${cmp.complaint_code} (${cmp.locality}) exceeded its 48h deadline at ${new Date(
                  nowIso
                ).toLocaleString()}. Technician: ${cmp.technician_name || 'Unassigned'}. Action required.`,
                nowIso
              );
            }

            if (cmp.assigned_technician_id) {
              db.prepare(
                `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
                 VALUES (?, ?, ?, ?, 'sla_escalated', '/technician/tasks', 0, ?)`
              ).run(
                crypto.randomUUID(),
                cmp.assigned_technician_id,
                `Overdue 48h Escalation: ${cmp.complaint_code}`,
                `Complaint ${cmp.complaint_code} in ${cmp.locality} crossed its 48-hour SLA deadline at ${new Date(
                  nowIso
                ).toLocaleString()} and is now monitored by Senior Authority.`,
                nowIso
              );
            }
          }

          escalatedCount += 1;
          continue;
        }

        // 2. Approaching deadline (< 24 hours remaining)
        if (remainingMs > 0 && remainingMs <= APPROACHING_THRESHOLD_MS) {
          if (cmp.escalation_status === 'within_sla') {
            db.prepare(
              `UPDATE complaints
               SET escalation_status = 'approaching_deadline',
                   escalation_deadline = ?,
                   approaching_notified_at = COALESCE(approaching_notified_at, ?)
               WHERE id = ? AND status NOT IN ('resolved', 'rejected')`
            ).run(deadlineIso, nowIso, cmp.id);

            if (!cmp.approaching_notified_at) {
              const remStr = formatDurationShort(remainingMs);
              for (const admin of admins) {
                db.prepare(
                  `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
                   VALUES (?, ?, ?, ?, 'sla_approaching', '/admin/escalations', 0, ?)`
                ).run(
                  crypto.randomUUID(),
                  admin.id,
                  `Approaching 48h Deadline: ${cmp.complaint_code}`,
                  `Complaint ${cmp.complaint_code} in ${cmp.locality} has ${remStr} remaining before automatic escalation (logged ${new Date(
                    nowIso
                  ).toLocaleString()}).`,
                  nowIso
                );
              }

              if (cmp.assigned_technician_id) {
                db.prepare(
                  `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
                   VALUES (?, ?, ?, ?, 'sla_approaching', '/technician/tasks', 0, ?)`
                ).run(
                  crypto.randomUUID(),
                  cmp.assigned_technician_id,
                  `Deadline Warning (<24h): ${cmp.complaint_code}`,
                  `Assigned outage ${cmp.complaint_code} in ${cmp.locality} has ${remStr} remaining before 48-hour escalation.`,
                  nowIso
                );
              }
            }

            approachingCount += 1;
          }
        }
      }
    })();

    return { escalatedCount, approachingCount };
  } finally {
    isSweeping = false;
  }
}

export function startEscalationScheduler(): void {
  if (schedulerHandle) return;
  try {
    runEscalationSweep();
  } catch (err) {
    console.error('Initial SLA escalation sweep error:', err);
  }
  schedulerHandle = setInterval(() => {
    try {
      runEscalationSweep();
    } catch (err) {
      console.error('Scheduled SLA escalation sweep error:', err);
    }
  }, SCHEDULER_INTERVAL_MS);
}

export function stopEscalationScheduler(): void {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}

export function syncEscalationOnResolution(
  complaintId: string,
  resolvedAtIso: string,
  finalStatus: string
): void {
  db.prepare(
    `UPDATE complaints
     SET escalation_status = CASE WHEN escalation_status = 'escalated' THEN 'escalated' ELSE 'resolved' END,
         resolution_timestamp = ?
     WHERE id = ?`
  ).run(resolvedAtIso, complaintId);

  db.prepare(
    `UPDATE escalation_history
     SET resolution_timestamp = ?,
         current_status = ?,
         updated_at = ?
     WHERE complaint_id = ? AND resolution_timestamp IS NULL`
  ).run(resolvedAtIso, finalStatus, resolvedAtIso, complaintId);
}

export function syncEscalationHistoryTechnician(
  complaintId: string,
  technicianId: string | null,
  technicianName: string
): void {
  db.prepare(
    `UPDATE escalation_history
     SET assigned_technician_id = ?,
         assigned_technician_name = ?,
         updated_at = ?
     WHERE complaint_id = ? AND resolution_timestamp IS NULL`
  ).run(technicianId, technicianName, new Date().toISOString(), complaintId);
}

export function simulateComplaintSlaForDev(
  complaintId: string,
  mode: 'approaching_24h' | 'overdue_48h' | 'fast_forward_seconds',
  secondsRemaining = 8
): {
  reportedAt: string;
  escalationDeadline: string;
  sweepResult: { escalatedCount: number; approachingCount: number };
} {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SLA simulation is strictly disabled in production.');
  }

  const complaint = db
    .prepare('SELECT id, status, sla_cycle FROM complaints WHERE id = ?')
    .get(complaintId) as { id: string; status: string; sla_cycle: number } | undefined;

  if (!complaint) {
    throw new Error('Complaint not found.');
  }
  if (complaint.status === 'resolved' || complaint.status === 'rejected') {
    throw new Error('Cannot simulate SLA deadline on an already resolved or rejected complaint.');
  }

  const nowMs = Date.now();
  let newDeadlineMs = nowMs;

  if (mode === 'approaching_24h') {
    // 18 hours left (30 hours elapsed out of 48h)
    newDeadlineMs = nowMs + 18 * 60 * 60 * 1000;
  } else if (mode === 'overdue_48h') {
    // 1 hour overdue (49 hours elapsed)
    newDeadlineMs = nowMs - 60 * 60 * 1000;
  } else {
    const safeSec = Math.max(2, Math.min(300, Math.floor(secondsRemaining)));
    newDeadlineMs = nowMs + safeSec * 1000;
  }

  const newReportedAtIso = new Date(newDeadlineMs - SLA_DURATION_MS).toISOString();
  const newDeadlineIso = new Date(newDeadlineMs).toISOString();

  // Reset cycle escalation state ONLY in dev simulator if re-running simulation on same test complaint
  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET reported_at = ?,
           escalation_deadline = ?,
           escalation_status = 'within_sla',
           escalated_at = NULL,
           escalation_reason = '',
           approaching_notified_at = NULL,
           escalation_notified_at = NULL,
           updated_at = ?
       WHERE id = ?`
    ).run(newReportedAtIso, newDeadlineIso, new Date(nowMs).toISOString(), complaintId);

    db.prepare('DELETE FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?').run(
      complaintId,
      complaint.sla_cycle
    );
  })();

  const sweepResult = runEscalationSweep();

  return {
    reportedAt: newReportedAtIso,
    escalationDeadline: newDeadlineIso,
    sweepResult,
  };
}

export function getEscalationManagementData() {
  const kpis = db
    .prepare(
      `SELECT
        COUNT(*) as totalComplaints,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') AND escalation_status = 'within_sla' THEN 1 ELSE 0 END) as withinSla,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') AND escalation_status = 'approaching_deadline' THEN 1 ELSE 0 END) as approachingDeadline,
        SUM(CASE WHEN escalation_status = 'escalated' THEN 1 ELSE 0 END) as totalEscalated,
        SUM(CASE WHEN escalation_status = 'escalated' AND status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as pendingEscalated,
        SUM(CASE WHEN escalation_status = 'escalated' AND status = 'resolved' THEN 1 ELSE 0 END) as resolvedAfterEscalation,
        AVG(
          CASE WHEN resolved_at IS NOT NULL
          THEN (julianday(resolved_at) - julianday(reported_at)) * 24.0
          ELSE NULL END
        ) as avgResolutionHours,
        AVG(
          CASE WHEN escalation_status = 'escalated' AND resolved_at IS NOT NULL
          THEN (julianday(resolved_at) - julianday(reported_at)) * 24.0
          ELSE NULL END
        ) as avgEscalatedResolutionHours
       FROM complaints`
    )
    .get() as {
    totalComplaints: number;
    withinSla: number | null;
    approachingDeadline: number | null;
    totalEscalated: number | null;
    pendingEscalated: number | null;
    resolvedAfterEscalation: number | null;
    avgResolutionHours: number | null;
    avgEscalatedResolutionHours: number | null;
  };

  const escalationsByLocality = db
    .prepare(
      `SELECT locality,
              COUNT(*) as totalEscalated,
              SUM(CASE WHEN resolution_timestamp IS NULL THEN 1 ELSE 0 END) as pendingEscalated,
              SUM(CASE WHEN resolution_timestamp IS NOT NULL THEN 1 ELSE 0 END) as resolvedEscalated
       FROM escalation_history
       GROUP BY locality
       ORDER BY totalEscalated DESC, locality ASC
       LIMIT 15`
    )
    .all();

  const escalationsOverTime = db
    .prepare(
      `SELECT substr(escalated_at, 1, 10) as date,
              COUNT(*) as escalated,
              SUM(CASE WHEN resolution_timestamp IS NOT NULL THEN 1 ELSE 0 END) as resolved
       FROM escalation_history
       GROUP BY substr(escalated_at, 1, 10)
       ORDER BY date ASC
       LIMIT 30`
    )
    .all();

  const technicianUnresolved = db
    .prepare(
      `SELECT u.full_name as technicianName,
              t.badge_code as badgeCode,
              COUNT(c.id) as unresolvedCount,
              SUM(CASE WHEN c.escalation_status = 'escalated' THEN 1 ELSE 0 END) as escalatedUnresolved,
              SUM(CASE WHEN c.escalation_status = 'approaching_deadline' THEN 1 ELSE 0 END) as approachingCount
       FROM users u
       JOIN technicians t ON t.user_id = u.id
       LEFT JOIN complaints c ON c.assigned_technician_id = u.id AND c.status NOT IN ('resolved', 'rejected')
       WHERE u.role = 'technician' AND u.is_active = 1
       GROUP BY u.id, u.full_name, t.badge_code
       ORDER BY unresolvedCount DESC, escalatedUnresolved DESC`
    )
    .all();

  const resolutionTimeByDay = db
    .prepare(
      `SELECT substr(resolved_at, 1, 10) as date,
              ROUND(AVG((julianday(resolved_at) - julianday(reported_at)) * 24.0), 2) as avgHours,
              COUNT(*) as resolvedCount
       FROM complaints
       WHERE resolved_at IS NOT NULL
       GROUP BY substr(resolved_at, 1, 10)
       ORDER BY date ASC
       LIMIT 30`
    )
    .all();

  const historyRows = db
    .prepare(
      `SELECT eh.*,
              c.status as live_complaint_status,
              c.priority as live_priority,
              c.title as complaint_title,
              c.address as complaint_address,
              c.assigned_technician_id as live_technician_id,
              tech.full_name as live_technician_name
       FROM escalation_history eh
       JOIN complaints c ON c.id = eh.complaint_id
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       ORDER BY eh.escalated_at DESC
       LIMIT 200`
    )
    .all() as Array<Record<string, unknown>>;

  const history = historyRows.map((row) => {
    const actions = db
      .prepare(
        `SELECT id, actor_id, actor_name, actor_role, action_type, details, created_at
         FROM escalation_actions
         WHERE escalation_history_id = ?
         ORDER BY created_at ASC`
      )
      .all(row.id);
    return {
      ...row,
      actions,
    };
  });

  return {
    stats: {
      totalComplaints: kpis.totalComplaints || 0,
      withinSla: kpis.withinSla || 0,
      approachingDeadline: kpis.approachingDeadline || 0,
      totalEscalated: kpis.totalEscalated || 0,
      pendingEscalated: kpis.pendingEscalated || 0,
      resolvedAfterEscalation: kpis.resolvedAfterEscalation || 0,
      avgResolutionHours:
        kpis.avgResolutionHours !== null ? Number(kpis.avgResolutionHours.toFixed(2)) : null,
      avgEscalatedResolutionHours:
        kpis.avgEscalatedResolutionHours !== null
          ? Number(kpis.avgEscalatedResolutionHours.toFixed(2))
          : null,
    },
    charts: {
      escalationsByLocality,
      escalationsOverTime,
      technicianUnresolved,
      resolutionTimeByDay,
    },
    history,
  };
}

