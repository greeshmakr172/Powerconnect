import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';
import { haversineMeters } from '../services/clustering.ts';

export const technicianRouter = Router();

technicianRouter.use(requireAuth, requireRole('technician'));

technicianRouter.get('/dashboard', (req: AuthenticatedRequest, res) => {
  const techId = req.user!.id;

  const stats = db
    .prepare(
      `SELECT
        COUNT(*) as totalAssigned,
        SUM(CASE WHEN status = 'assigned' THEN 1 ELSE 0 END) as pendingTasks,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as inProgressTasks,
        SUM(CASE WHEN status IN ('restoration_reported', 'resolved') THEN 1 ELSE 0 END) as completedTasks
       FROM complaints
       WHERE assigned_technician_id = ?`
    )
    .get(techId) as {
    totalAssigned: number;
    pendingTasks: number | null;
    inProgressTasks: number | null;
    completedTasks: number | null;
  };

  const techProfile = db
    .prepare(
      `SELECT badge_code, specialization, service_locality, availability, current_lat, current_lng, completed_count
       FROM technicians WHERE user_id = ?`
    )
    .get(techId) as
    | {
        badge_code: string;
        specialization: string;
        service_locality: string;
        availability: string;
        current_lat: number | null;
        current_lng: number | null;
        completed_count: number;
      }
    | undefined;

  const recentTasks = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.locality, c.address, c.latitude, c.longitude,
              c.status, c.priority, c.reported_at, c.updated_at,
              c.escalation_deadline, c.escalation_status, c.escalated_at, c.escalation_reason,
              c.authority_remarks, c.resolution_timestamp,
              a.status as assignment_status, a.notes as assignment_notes, a.assigned_at
       FROM complaints c
       LEFT JOIN assignments a ON a.complaint_id = c.id AND a.technician_id = ? AND a.status != 'reassigned'
       WHERE c.assigned_technician_id = ?
       ORDER BY c.updated_at DESC
       LIMIT 10`
    )
    .all(techId, techId);

  res.json({
    stats: {
      totalAssigned: stats.totalAssigned || 0,
      pendingTasks: stats.pendingTasks || 0,
      inProgressTasks: stats.inProgressTasks || 0,
      completedTasks: stats.completedTasks || 0,
    },
    profile: techProfile ?? null,
    recentTasks,
  });
});

technicianRouter.get('/tasks', (req: AuthenticatedRequest, res) => {
  const techId = req.user!.id;
  const scope = req.query.scope === 'history' ? 'history' : 'active';

  const whereStatus =
    scope === 'history'
      ? "c.status IN ('restoration_reported', 'resolved')"
      : "c.status IN ('assigned', 'in_progress')";

  const tasks = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.description, c.locality, c.address,
              c.latitude, c.longitude, c.status, c.priority, c.attachment_id,
              c.restoration_notes, c.reported_at, c.updated_at, c.resolved_at,
              c.escalation_deadline, c.escalation_status, c.escalated_at, c.escalation_reason,
              c.authority_remarks, c.resolution_timestamp,
              w.weather_summary, w.risk_level, w.temperature_c, w.wind_speed_kmh,
              a.id as assignment_id, a.status as assignment_status, a.notes as assignment_notes, a.assigned_at
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       LEFT JOIN assignments a ON a.complaint_id = c.id AND a.technician_id = ? AND a.status != 'reassigned'
       WHERE c.assigned_technician_id = ? AND ${whereStatus}
       ORDER BY c.updated_at DESC`
    )
    .all(techId, techId);

  res.json({ tasks });
});

technicianRouter.get('/nearby', (req: AuthenticatedRequest, res) => {
  const techId = req.user!.id;
  const tech = db
    .prepare('SELECT current_lat, current_lng, service_locality FROM technicians WHERE user_id = ?')
    .get(techId) as
    | { current_lat: number | null; current_lng: number | null; service_locality: string }
    | undefined;

  const latParam = parseFloat(String(req.query.lat ?? ''));
  const lngParam = parseFloat(String(req.query.lng ?? ''));
  const refLat = Number.isFinite(latParam) ? latParam : tech?.current_lat ?? null;
  const refLng = Number.isFinite(lngParam) ? lngParam : tech?.current_lng ?? null;

  // Privacy-safe nearby active outages (no resident PII exposed)
  const active = db
    .prepare(
      `SELECT id, complaint_code, title, locality, latitude, longitude, status, priority, reported_at,
              CASE WHEN assigned_technician_id = ? THEN 1 ELSE 0 END as is_mine
       FROM complaints
       WHERE status NOT IN ('resolved', 'rejected')
       ORDER BY reported_at DESC
       LIMIT 100`
    )
    .all(techId) as Array<{
    id: string;
    complaint_code: string;
    title: string;
    locality: string;
    latitude: number;
    longitude: number;
    status: string;
    priority: string;
    reported_at: string;
    is_mine: number;
  }>;

  const enriched = active.map((row) => ({
    ...row,
    distanceMeters:
      refLat !== null && refLng !== null
        ? Math.round(haversineMeters(refLat, refLng, row.latitude, row.longitude))
        : null,
  }));

  enriched.sort((a, b) => {
    if (a.distanceMeters !== null && b.distanceMeters !== null) {
      return a.distanceMeters - b.distanceMeters;
    }
    return b.reported_at.localeCompare(a.reported_at);
  });

  res.json({ nearbyOutages: enriched });
});

technicianRouter.post('/tasks/:id/acknowledge', (req: AuthenticatedRequest, res) => {
  const techId = req.user!.id;
  const complaintId = req.params.id;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : '';

  const complaint = db
    .prepare('SELECT id, complaint_code, status, assigned_technician_id FROM complaints WHERE id = ?')
    .get(complaintId) as
    | { id: string; complaint_code: string; status: string; assigned_technician_id: string | null }
    | undefined;

  if (!complaint || complaint.assigned_technician_id !== techId) {
    res.status(404).json({ error: 'Assigned task not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `UPDATE assignments
       SET status = 'acknowledged', notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = ?
       WHERE complaint_id = ? AND technician_id = ? AND status = 'assigned'`
    ).run(notes, notes, now, complaintId, techId);

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'technician', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      complaint.status,
      techId,
      req.user!.fullName,
      notes || 'Technician acknowledged assignment.',
      now
    );
  })();

  res.json({ ok: true });
});

technicianRouter.post('/tasks/:id/status', (req: AuthenticatedRequest, res) => {
  const techId = req.user!.id;
  const complaintId = req.params.id;
  const targetStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 600) : '';

  if (targetStatus !== 'in_progress' && targetStatus !== 'restoration_reported') {
    res.status(400).json({
      error: 'Technicians may only update tasks to in_progress or restoration_reported.',
    });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, resident_id, status, assigned_technician_id, locality,
              escalation_status, assigned_authority, sla_cycle
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        resident_id: string;
        status: string;
        assigned_technician_id: string | null;
        locality: string;
        escalation_status: string;
        assigned_authority: string | null;
        sla_cycle: number;
      }
    | undefined;

  if (!complaint || complaint.assigned_technician_id !== techId) {
    res.status(403).json({ error: 'You can only update complaints assigned to you.' });
    return;
  }

  const validTransitions: Record<string, string[]> = {
    assigned: ['in_progress'],
    in_progress: ['restoration_reported'],
  };

  if (!validTransitions[complaint.status]?.includes(targetStatus)) {
    res.status(400).json({
      error: `Invalid status transition from ${complaint.status} to ${targetStatus}.`,
    });
    return;
  }

  if (targetStatus === 'restoration_reported' && notes.length < 5) {
    res.status(400).json({
      error: 'Please enter restoration details (at least 5 characters) when reporting restoration.',
    });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET status = ?,
           restoration_notes = CASE WHEN ? = 'restoration_reported' THEN ? ELSE restoration_notes END,
           updated_at = ?
       WHERE id = ?`
    ).run(targetStatus, targetStatus, notes, now, complaintId);

    db.prepare(
      `UPDATE assignments
       SET status = ?, notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = ?
       WHERE complaint_id = ? AND technician_id = ? AND status != 'reassigned'`
    ).run(targetStatus, notes, notes, now, complaintId, techId);

    db.prepare(
      `UPDATE technicians
       SET availability = CASE WHEN ? = 'in_progress' THEN 'busy' ELSE 'available' END
       WHERE user_id = ?`
    ).run(targetStatus, techId);

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'technician', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      targetStatus,
      techId,
      req.user!.fullName,
      notes || `Technician moved task to ${targetStatus}.`,
      now
    );

    // Notify resident
    const residentTitle =
      targetStatus === 'in_progress'
        ? `Repair In Progress: ${complaint.complaint_code}`
        : `Restoration Reported: ${complaint.complaint_code}`;
    const residentMsg =
      targetStatus === 'in_progress'
        ? `Field technician ${req.user!.fullName} has started work on your outage report in ${complaint.locality}.`
        : `Power restoration has been reported for ${complaint.complaint_code}. Final admin confirmation is pending.`;

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'status_update', '/resident/complaints', 0, ?)`
    ).run(crypto.randomUUID(), complaint.resident_id, residentTitle, residentMsg, now);

    // Notify admins
    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
      .all() as Array<{ id: string }>;
    for (const admin of admins) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, '/admin/complaints', 0, ?)`
      ).run(
        crypto.randomUUID(),
        admin.id,
        targetStatus === 'restoration_reported'
          ? `Restoration Reported: ${complaint.complaint_code}`
          : `Technician Progress: ${complaint.complaint_code}`,
        `${req.user!.fullName} updated ${complaint.complaint_code} (${complaint.locality}) to ${targetStatus}.${notes ? ' Notes: ' + notes : ''}`,
        targetStatus === 'restoration_reported' ? 'restoration_reported' : 'task_update',
        now
      );
    }

    if (
      targetStatus === 'restoration_reported' &&
      (complaint.escalation_status === 'escalated' || Boolean(complaint.assigned_authority))
    ) {
      const seniorAuthorities = db
        .prepare("SELECT id FROM users WHERE role = 'senior_authority' AND is_active = 1")
        .all() as Array<{ id: string }>;

      for (const sa of seniorAuthorities) {
        db.prepare(
          `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
           VALUES (?, ?, ?, ?, 'restoration_reported', '/senior/escalations', 0, ?)`
        ).run(
          crypto.randomUUID(),
          sa.id,
          `Escalated Repair Completed: ${complaint.complaint_code}`,
          `Technician ${req.user!.fullName} reported restoration for escalated complaint ${complaint.complaint_code} (${complaint.locality}). Ready for final verification.`,
          now
        );
      }

      const histRow = db
        .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
        .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

      if (histRow) {
        db.prepare(
          `UPDATE escalation_history SET current_status = 'restoration_reported', updated_at = ? WHERE id = ?`
        ).run(now, histRow.id);

        db.prepare(
          `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
           VALUES (?, ?, ?, ?, ?, 'technician', 'restoration_reported', ?, ?)`
        ).run(
          crypto.randomUUID(),
          histRow.id,
          complaintId,
          techId,
          req.user!.fullName,
          notes,
          now
        );
      }
    }
  })();

  res.json({ ok: true, status: targetStatus });
});

technicianRouter.post('/tasks/:id/delay-remark', (req: AuthenticatedRequest, res) => {
  const techId = req.user!.id;
  const complaintId = req.params.id;
  const rawNote = typeof req.body?.notes === 'string' ? req.body.notes : typeof req.body?.remark === 'string' ? req.body.remark : '';
  const notes = rawNote.trim().slice(0, 600);

  if (notes.length < 5) {
    res.status(400).json({ error: 'Please provide a delay explanation of at least 5 characters.' });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, status, assigned_technician_id, locality, escalation_status, sla_cycle
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        status: string;
        assigned_technician_id: string | null;
        locality: string;
        escalation_status: string;
        sla_cycle: number;
      }
    | undefined;

  if (!complaint || complaint.assigned_technician_id !== techId) {
    res.status(403).json({ error: 'You can only add delay remarks to complaints assigned to you.' });
    return;
  }

  if (complaint.status === 'resolved' || complaint.status === 'rejected') {
    res.status(400).json({ error: 'Cannot log delay remarks on a closed complaint.' });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare('UPDATE complaints SET updated_at = ? WHERE id = ?').run(now, complaintId);

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'technician', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      complaint.status,
      techId,
      req.user!.fullName,
      `Delay Remark: ${notes}`,
      now
    );

    const histRow = db
      .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
      .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

    if (histRow) {
      db.prepare(
        `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, 'technician', 'delay_remark', ?, ?)`
      ).run(
        crypto.randomUUID(),
        histRow.id,
        complaintId,
        techId,
        req.user!.fullName,
        notes,
        now
      );
    }

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
      .all() as Array<{ id: string }>;
    for (const admin of admins) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'delay_remark', '/admin/complaints', 0, ?)`
      ).run(
        crypto.randomUUID(),
        admin.id,
        `Technician Delay Remark: ${complaint.complaint_code}`,
        `${req.user!.fullName} logged a delay remark on ${complaint.complaint_code} (${complaint.locality}): ${notes}`,
        now
      );
    }

    if (complaint.escalation_status === 'escalated') {
      const seniorAuthorities = db
        .prepare("SELECT id FROM users WHERE role = 'senior_authority' AND is_active = 1")
        .all() as Array<{ id: string }>;
      for (const sa of seniorAuthorities) {
        db.prepare(
          `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
           VALUES (?, ?, ?, ?, 'delay_remark', '/senior/escalations', 0, ?)`
        ).run(
          crypto.randomUUID(),
          sa.id,
          `Escalated Delay Remark: ${complaint.complaint_code}`,
          `${req.user!.fullName} logged a delay remark on escalated complaint ${complaint.complaint_code}: ${notes}`,
          now
        );
      }
    }
  })();

  res.json({ ok: true });
});

technicianRouter.patch('/availability', (req: AuthenticatedRequest, res) => {
  const availability = req.body?.availability;
  if (availability !== 'available' && availability !== 'busy' && availability !== 'off_duty') {
    res.status(400).json({ error: 'Invalid availability status.' });
    return;
  }

  const lat = typeof req.body?.lat === 'number' ? req.body.lat : null;
  const lng = typeof req.body?.lng === 'number' ? req.body.lng : null;

  db.prepare(
    `UPDATE technicians
     SET availability = ?,
         current_lat = COALESCE(?, current_lat),
         current_lng = COALESCE(?, current_lng)
     WHERE user_id = ?`
  ).run(availability, lat, lng, req.user!.id);

  res.json({ ok: true, availability });
});
