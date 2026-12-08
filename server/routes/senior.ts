import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';
import {
  getEscalationManagementData,
  simulateComplaintSlaForDev,
  syncEscalationHistoryTechnician,
  syncEscalationOnResolution,
} from '../services/escalation.ts';

export const seniorRouter = Router();

seniorRouter.use(requireAuth, requireRole('senior_authority'));

seniorRouter.get('/dashboard', (_req, res) => {
  const management = getEscalationManagementData();

  const activeEscalated = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.locality, c.address, c.status, c.priority,
              c.reported_at, c.escalation_deadline, c.escalation_status, c.escalated_at,
              c.escalation_reason, c.authority_remarks, c.assigned_technician_id,
              tech.full_name as technician_name, tmeta.badge_code as technician_badge,
              res.full_name as resident_name, res.phone as resident_phone
       FROM complaints c
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       LEFT JOIN technicians tmeta ON tmeta.user_id = c.assigned_technician_id
       LEFT JOIN users res ON res.id = c.resident_id
       WHERE c.escalation_status = 'escalated' AND c.status NOT IN ('resolved', 'rejected')
       ORDER BY c.escalated_at DESC
       LIMIT 15`
    )
    .all();

  const recentResolvedEscalated = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.locality, c.status, c.priority,
              c.reported_at, c.escalated_at, c.resolution_timestamp,
              tech.full_name as technician_name
       FROM complaints c
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       WHERE c.escalation_status = 'escalated' AND c.status = 'resolved'
       ORDER BY c.resolution_timestamp DESC
       LIMIT 8`
    )
    .all();

  res.json({
    stats: management.stats,
    activeEscalated,
    recentResolvedEscalated,
  });
});

seniorRouter.get('/escalations', (req, res) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'unresolved';
  const locality = typeof req.query.locality === 'string' ? req.query.locality.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: string[] = ["c.escalation_status = 'escalated'"];
  const params: unknown[] = [];

  if (statusFilter === 'unresolved') {
    conditions.push("c.status NOT IN ('resolved', 'rejected')");
  } else if (statusFilter === 'resolved') {
    conditions.push("c.status = 'resolved'");
  }

  if (locality && locality !== 'all') {
    conditions.push('LOWER(c.locality) LIKE ?');
    params.push(`%${locality.toLowerCase()}%`);
  }

  if (search) {
    conditions.push(
      '(LOWER(c.complaint_code) LIKE ? OR LOWER(c.title) LIKE ? OR LOWER(c.locality) LIKE ? OR LOWER(c.address) LIKE ?)'
    );
    const pattern = `%${search.toLowerCase()}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const complaints = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.resident_id, c.title, c.description,
              c.latitude, c.longitude, c.locality, c.address, c.status, c.priority,
              c.attachment_id, c.weather_record_id, c.admin_notes, c.authority_remarks,
              c.restoration_notes, c.assigned_technician_id, c.incident_id,
              c.reported_at, c.updated_at, c.resolved_at,
              c.escalation_deadline, c.escalation_status, c.escalated_at, c.escalation_reason,
              c.assigned_authority, c.resolution_timestamp, c.sla_cycle,
              w.risk_level as weather_risk_level, w.weather_summary,
              tech.full_name as technician_name, tmeta.badge_code as technician_badge,
              res.full_name as resident_name, res.email as resident_email, res.phone as resident_phone
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       LEFT JOIN technicians tmeta ON tmeta.user_id = c.assigned_technician_id
       LEFT JOIN users res ON res.id = c.resident_id
       ${whereClause}
       ORDER BY CASE WHEN c.status IN ('resolved', 'rejected') THEN 1 ELSE 0 END ASC,
                c.escalated_at DESC
       LIMIT 250`
    )
    .all(...params);

  res.json({ complaints });
});

seniorRouter.get('/technicians', (_req, res) => {
  const technicians = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.is_active,
              t.badge_code, t.specialization, t.service_locality, t.availability,
              t.completed_count,
              (SELECT COUNT(*) FROM complaints c WHERE c.assigned_technician_id = u.id AND c.status NOT IN ('resolved', 'rejected')) as active_tasks
       FROM users u
       JOIN technicians t ON t.user_id = u.id
       WHERE u.role = 'technician' AND u.is_active = 1
       ORDER BY u.full_name ASC`
    )
    .all();

  res.json({ technicians });
});

seniorRouter.post('/complaints/:id/assign', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const technicianId = typeof req.body?.technicianId === 'string' ? req.body.technicianId.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 600) : '';

  if (!technicianId) {
    res.status(400).json({ error: 'A technician must be selected.' });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, resident_id, status, locality, assigned_technician_id,
              escalation_status, sla_cycle
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        resident_id: string;
        status: string;
        locality: string;
        assigned_technician_id: string | null;
        escalation_status: string;
        sla_cycle: number;
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  if (complaint.escalation_status !== 'escalated') {
    res.status(400).json({ error: 'Senior Authority can only manage escalated complaints.' });
    return;
  }
  if (['resolved', 'rejected'].includes(complaint.status)) {
    res.status(400).json({ error: `Cannot assign a technician to a ${complaint.status} complaint.` });
    return;
  }

  const tech = db
    .prepare(
      `SELECT u.id, u.full_name, u.is_active
       FROM users u JOIN technicians t ON t.user_id = u.id
       WHERE u.id = ? AND u.role = 'technician'`
    )
    .get(technicianId) as { id: string; full_name: string; is_active: number } | undefined;

  if (!tech || tech.is_active !== 1) {
    res.status(404).json({ error: 'Active technician not found.' });
    return;
  }

  const previousTechId = complaint.assigned_technician_id;
  const isReassignment = Boolean(previousTechId);
  const now = new Date().toISOString();

  db.transaction(() => {
    if (isReassignment) {
      db.prepare(
        `UPDATE assignments
         SET status = 'reassigned', updated_at = ?
         WHERE complaint_id = ? AND status NOT IN ('completed', 'reassigned')`
      ).run(now, complaintId);
    }

    db.prepare(
      `INSERT INTO assignments (id, complaint_id, technician_id, assigned_by, status, notes, assigned_at, updated_at)
       VALUES (?, ?, ?, ?, 'assigned', ?, ?, ?)`
    ).run(crypto.randomUUID(), complaintId, tech.id, req.user!.id, notes, now, now);

    // Never reset reported_at or escalation_deadline
    db.prepare(
      `UPDATE complaints
       SET status = 'assigned',
           assigned_technician_id = ?,
           assigned_authority = COALESCE(assigned_authority, ?),
           updated_at = ?
       WHERE id = ?`
    ).run(tech.id, req.user!.id, now, complaintId);

    syncEscalationHistoryTechnician(complaintId, tech.id, tech.full_name);

    const histRow = db
      .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
      .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

    if (histRow) {
      db.prepare(
        `UPDATE escalation_history
         SET assigned_authority_id = COALESCE(assigned_authority_id, ?),
             assigned_authority_name = CASE WHEN assigned_authority_name = '' THEN ? ELSE assigned_authority_name END,
             current_status = 'assigned',
             updated_at = ?
         WHERE id = ?`
      ).run(req.user!.id, req.user!.fullName, now, histRow.id);

      db.prepare(
        `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, 'senior_authority', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        histRow.id,
        complaintId,
        req.user!.id,
        req.user!.fullName,
        isReassignment ? 'authority_reassigned_technician' : 'authority_assigned_technician',
        `Senior Authority ${isReassignment ? 'reassigned' : 'assigned'} ${tech.full_name}.${notes ? ' Instructions: ' + notes : ''}`,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, 'assigned', ?, ?, 'senior_authority', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      req.user!.id,
      req.user!.fullName,
      notes || `Senior Authority ${isReassignment ? 'reassigned' : 'assigned'} technician ${tech.full_name}.`,
      now
    );

    if (previousTechId && previousTechId !== tech.id) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'technician_reassigned', '/technician/tasks', 0, ?)`
      ).run(
        crypto.randomUUID(),
        previousTechId,
        `Authority Reassignment: ${complaint.complaint_code}`,
        `Senior Authority reassigned escalated complaint ${complaint.complaint_code} (${complaint.locality}) to ${tech.full_name}.`,
        now
      );
    }

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'new_assignment', '/technician/tasks', 0, ?)`
    ).run(
      crypto.randomUUID(),
      tech.id,
      `Priority Escalated Assignment: ${complaint.complaint_code}`,
      `Senior Authority ${req.user!.fullName} assigned escalated complaint ${complaint.complaint_code} in ${complaint.locality} to you.${notes ? ' Instructions: ' + notes : ''}`,
      now
    );

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
      .all() as Array<{ id: string }>;
    for (const admin of admins) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'technician_reassigned', '/admin/escalations', 0, ?)`
      ).run(
        crypto.randomUUID(),
        admin.id,
        `Authority Dispatch Update: ${complaint.complaint_code}`,
        `Senior Authority ${req.user!.fullName} ${isReassignment ? 'reassigned' : 'assigned'} ${complaint.complaint_code} to ${tech.full_name}.`,
        now
      );
    }

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'technician_assigned', '/resident/complaints', 0, ?)`
    ).run(
      crypto.randomUUID(),
      complaint.resident_id,
      `Priority Crew Dispatched: ${complaint.complaint_code}`,
      `Technician ${tech.full_name} has been dispatched under escalation oversight for your outage in ${complaint.locality}.`,
      now
    );
  })();

  res.json({ ok: true, status: 'assigned', technicianName: tech.full_name });
});

seniorRouter.post('/complaints/:id/priority', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const priority = typeof req.body?.priority === 'string' ? req.body.priority.trim() : '';
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';

  if (!['high', 'critical'].includes(priority)) {
    res.status(400).json({ error: 'Senior Authority priority must be high or critical.' });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, status, priority, locality, assigned_technician_id,
              escalation_status, sla_cycle
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        status: string;
        priority: string;
        locality: string;
        assigned_technician_id: string | null;
        escalation_status: string;
        sla_cycle: number;
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  if (complaint.escalation_status !== 'escalated') {
    res.status(400).json({ error: 'Senior Authority can only modify escalated complaints.' });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare('UPDATE complaints SET priority = ?, updated_at = ? WHERE id = ?').run(
      priority,
      now,
      complaintId
    );

    const histRow = db
      .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
      .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

    if (histRow) {
      db.prepare('UPDATE escalation_history SET escalated_priority = ?, updated_at = ? WHERE id = ?').run(
        priority,
        now,
        histRow.id
      );

      db.prepare(
        `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, 'senior_authority', 'priority_increased', ?, ?)`
      ).run(
        crypto.randomUUID(),
        histRow.id,
        complaintId,
        req.user!.id,
        req.user!.fullName,
        `Priority updated from ${complaint.priority} to ${priority}.${reason ? ' Reason: ' + reason : ''}`,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'senior_authority', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      complaint.status,
      req.user!.id,
      req.user!.fullName,
      `Senior Authority set priority to ${priority.toUpperCase()}.${reason ? ' ' + reason : ''}`,
      now
    );
  })();

  res.json({ ok: true, priority });
});

seniorRouter.post('/complaints/:id/remarks', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const remarks = typeof req.body?.remarks === 'string' ? req.body.remarks.trim().slice(0, 1000) : '';

  if (remarks.length < 4) {
    res.status(400).json({ error: 'Instructions or remarks must be at least 4 characters.' });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, status, locality, assigned_technician_id,
              escalation_status, sla_cycle
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        status: string;
        locality: string;
        assigned_technician_id: string | null;
        escalation_status: string;
        sla_cycle: number;
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  if (complaint.escalation_status !== 'escalated') {
    res.status(400).json({ error: 'Senior Authority remarks apply only to escalated complaints.' });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET authority_remarks = ?,
           assigned_authority = COALESCE(assigned_authority, ?),
           updated_at = ?
       WHERE id = ?`
    ).run(remarks, req.user!.id, now, complaintId);

    const histRow = db
      .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
      .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

    if (histRow) {
      db.prepare(
        `UPDATE escalation_history
         SET authority_remarks = ?,
             assigned_authority_id = COALESCE(assigned_authority_id, ?),
             assigned_authority_name = CASE WHEN assigned_authority_name = '' THEN ? ELSE assigned_authority_name END,
             updated_at = ?
         WHERE id = ?`
      ).run(remarks, req.user!.id, req.user!.fullName, now, histRow.id);

      db.prepare(
        `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, 'senior_authority', 'authority_remark', ?, ?)`
      ).run(
        crypto.randomUUID(),
        histRow.id,
        complaintId,
        req.user!.id,
        req.user!.fullName,
        remarks,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'senior_authority', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      complaint.status,
      req.user!.id,
      req.user!.fullName,
      `Senior Authority Instruction: ${remarks}`,
      now
    );

    if (complaint.assigned_technician_id) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'senior_instruction', '/technician/tasks', 0, ?)`
      ).run(
        crypto.randomUUID(),
        complaint.assigned_technician_id,
        `Senior Authority Instruction: ${complaint.complaint_code}`,
        `${req.user!.fullName} issued instructions on ${complaint.complaint_code} (${complaint.locality}): ${remarks}`,
        now
      );
    }

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
      .all() as Array<{ id: string }>;
    for (const admin of admins) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'senior_instruction', '/admin/escalations', 0, ?)`
      ).run(
        crypto.randomUUID(),
        admin.id,
        `Authority Instruction: ${complaint.complaint_code}`,
        `${req.user!.fullName} added remarks on escalated complaint ${complaint.complaint_code}: ${remarks}`,
        now
      );
    }
  })();

  res.json({ ok: true, authorityRemarks: remarks });
});

seniorRouter.post('/complaints/:id/resolve', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 600) : '';

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, resident_id, status, locality, assigned_technician_id,
              escalation_status, sla_cycle
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        resident_id: string;
        status: string;
        locality: string;
        assigned_technician_id: string | null;
        escalation_status: string;
        sla_cycle: number;
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  if (complaint.escalation_status !== 'escalated') {
    res.status(400).json({ error: 'Only escalated complaints can be closed via Senior Authority.' });
    return;
  }
  if (complaint.status === 'resolved' || complaint.status === 'rejected') {
    res.status(400).json({ error: `Complaint is already ${complaint.status}.` });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET status = 'resolved',
           authority_remarks = CASE WHEN ? != '' THEN ? ELSE authority_remarks END,
           assigned_authority = COALESCE(assigned_authority, ?),
           resolved_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(notes, notes, req.user!.id, now, now, complaintId);

    syncEscalationOnResolution(complaintId, now, 'resolved');

    const histRow = db
      .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
      .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

    if (histRow) {
      db.prepare(
        `UPDATE escalation_history
         SET assigned_authority_id = COALESCE(assigned_authority_id, ?),
             assigned_authority_name = CASE WHEN assigned_authority_name = '' THEN ? ELSE assigned_authority_name END,
             authority_remarks = CASE WHEN ? != '' THEN ? ELSE authority_remarks END,
             updated_at = ?
         WHERE id = ?`
      ).run(req.user!.id, req.user!.fullName, notes, notes, now, histRow.id);

      db.prepare(
        `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, 'senior_authority', 'authority_resolved', ?, ?)`
      ).run(
        crypto.randomUUID(),
        histRow.id,
        complaintId,
        req.user!.id,
        req.user!.fullName,
        notes || 'Senior Authority verified restoration and marked escalated complaint resolved.',
        now
      );
    }

    if (complaint.assigned_technician_id) {
      db.prepare(
        `UPDATE assignments
         SET status = 'completed', completed_at = ?, updated_at = ?
         WHERE complaint_id = ? AND technician_id = ? AND status != 'reassigned'`
      ).run(now, now, complaintId, complaint.assigned_technician_id);

      db.prepare(
        `UPDATE technicians
         SET completed_count = completed_count + 1, availability = 'available'
         WHERE user_id = ?`
      ).run(complaint.assigned_technician_id);

      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'task_resolved', '/technician/history', 0, ?)`
      ).run(
        crypto.randomUUID(),
        complaint.assigned_technician_id,
        `Escalation Resolved: ${complaint.complaint_code}`,
        `Senior Authority ${req.user!.fullName} closed escalated complaint ${complaint.complaint_code} (${complaint.locality}).`,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, 'resolved', ?, ?, 'senior_authority', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      req.user!.id,
      req.user!.fullName,
      notes || 'Escalated outage resolved and closed by Senior Authority.',
      now
    );

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'restoration_update', '/resident/complaints', 0, ?)`
    ).run(
      crypto.randomUUID(),
      complaint.resident_id,
      `Power Restored & Confirmed: ${complaint.complaint_code}`,
      `Your escalated outage report in ${complaint.locality} has been resolved.${notes ? ' Note: ' + notes : ''}`,
      now
    );

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
      .all() as Array<{ id: string }>;
    for (const admin of admins) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'escalated_resolved', '/admin/escalations', 0, ?)`
      ).run(
        crypto.randomUUID(),
        admin.id,
        `Authority Resolved Escalation: ${complaint.complaint_code}`,
        `Senior Authority ${req.user!.fullName} resolved escalated complaint ${complaint.complaint_code} (${complaint.locality}).`,
        now
      );
    }
  })();

  res.json({ ok: true, status: 'resolved' });
});

seniorRouter.get('/history', (_req, res) => {
  res.json(getEscalationManagementData());
});

seniorRouter.get('/analytics', (_req, res) => {
  res.json(getEscalationManagementData());
});

seniorRouter.post('/dev/complaints/:id/simulate-sla', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    res.status(403).json({ error: 'SLA simulation tools are disabled in production.' });
    return;
  }

  const complaintId = req.params.id;
  const mode = req.body?.mode;
  const secondsRemaining = Number(req.body?.secondsRemaining ?? 8);

  if (
    mode !== 'approaching_24h' &&
    mode !== 'overdue_48h' &&
    mode !== 'fast_forward_seconds'
  ) {
    res.status(400).json({ error: 'Invalid simulation mode.' });
    return;
  }

  try {
    const result = simulateComplaintSlaForDev(complaintId, mode, secondsRemaining);
    res.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SLA simulation failed.';
    res.status(400).json({ error: msg });
  }
});
