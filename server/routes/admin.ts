import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, hashPassword, requireAuth, requireRole } from '../auth.ts';
import { db, getSetting, setSetting } from '../db.ts';
import { runOutageClustering } from '../services/clustering.ts';
import {
  calculateEscalationDeadline,
  getEscalationManagementData,
  simulateComplaintSlaForDev,
  syncEscalationHistoryTechnician,
  syncEscalationOnResolution,
} from '../services/escalation.ts';
import { analyzeIncidentWithGemini } from '../services/gemini.ts';
import { utilityAdapter } from '../services/utilityAdapter.ts';
import { WEATHER_DISCLAIMER } from '../services/weather.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/dashboard', (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) as totalReports,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as activeOutages,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pendingComplaints,
        SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) as verifiedComplaints,
        SUM(CASE WHEN status = 'assigned' THEN 1 ELSE 0 END) as assignedComplaints,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as inProgressComplaints,
        SUM(CASE WHEN status = 'restoration_reported' THEN 1 ELSE 0 END) as restorationReportedComplaints,
        SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolvedComplaints,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') AND escalation_status = 'within_sla' THEN 1 ELSE 0 END) as withinSlaCount,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') AND escalation_status = 'approaching_deadline' THEN 1 ELSE 0 END) as approachingDeadlineCount,
        SUM(CASE WHEN escalation_status = 'escalated' THEN 1 ELSE 0 END) as escalatedCount,
        SUM(CASE WHEN escalation_status = 'escalated' AND status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as pendingEscalatedCount,
        SUM(CASE WHEN escalation_status = 'escalated' AND status = 'resolved' THEN 1 ELSE 0 END) as resolvedAfterEscalationCount
       FROM complaints`
    )
    .get() as Record<string, number | null>;

  const totalResidents = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'resident' AND is_active = 1")
      .get() as { cnt: number }
  ).cnt;

  const techStats = db
    .prepare(
      `SELECT
        COUNT(*) as totalTechnicians,
        SUM(CASE WHEN t.availability = 'available' THEN 1 ELSE 0 END) as availableTechnicians
       FROM technicians t
       JOIN users u ON u.id = t.user_id
       WHERE u.is_active = 1`
    )
    .get() as { totalTechnicians: number; availableTechnicians: number | null };

  const potentialIncidents = (
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM outage_incidents WHERE status IN ('potential', 'under_review', 'confirmed')"
      )
      .get() as { cnt: number }
  ).cnt;

  const recentComplaints = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.locality, c.status, c.priority, c.reported_at,
              c.escalation_deadline, c.escalation_status, c.escalated_at,
              w.risk_level as weather_risk_level, u.full_name as resident_name
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       LEFT JOIN users u ON u.id = c.resident_id
       ORDER BY c.reported_at DESC
       LIMIT 8`
    )
    .all();

  res.json({
    stats: {
      totalReports: counts.totalReports || 0,
      activeOutages: counts.activeOutages || 0,
      pendingComplaints: counts.pendingComplaints || 0,
      verifiedComplaints: counts.verifiedComplaints || 0,
      assignedComplaints: counts.assignedComplaints || 0,
      inProgressComplaints: counts.inProgressComplaints || 0,
      restorationReportedComplaints: counts.restorationReportedComplaints || 0,
      resolvedComplaints: counts.resolvedComplaints || 0,
      withinSlaCount: counts.withinSlaCount || 0,
      approachingDeadlineCount: counts.approachingDeadlineCount || 0,
      escalatedCount: counts.escalatedCount || 0,
      pendingEscalatedCount: counts.pendingEscalatedCount || 0,
      resolvedAfterEscalationCount: counts.resolvedAfterEscalationCount || 0,
      totalResidents,
      totalTechnicians: techStats.totalTechnicians || 0,
      availableTechnicians: techStats.availableTechnicians || 0,
      potentialIncidents,
    },
    recentComplaints,
  });
});

adminRouter.get('/technicians', (_req, res) => {
  const technicians = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.is_active, u.created_at,
              t.badge_code, t.specialization, t.service_locality, t.availability,
              t.current_lat, t.current_lng, t.completed_count,
              (SELECT COUNT(*) FROM complaints c WHERE c.assigned_technician_id = u.id AND c.status IN ('assigned', 'in_progress')) as active_tasks
       FROM users u
       JOIN technicians t ON t.user_id = u.id
       WHERE u.role = 'technician'
       ORDER BY u.full_name ASC`
    )
    .all();

  res.json({ technicians });
});

adminRouter.post('/technicians', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 120) : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '';
  const specialization =
    typeof req.body?.specialization === 'string' && req.body.specialization.trim()
      ? req.body.specialization.trim().slice(0, 120)
      : 'Distribution Grid';
  const serviceLocality =
    typeof req.body?.serviceLocality === 'string' && req.body.serviceLocality.trim()
      ? req.body.serviceLocality.trim().slice(0, 120)
      : 'Central Zone';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid technician email is required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
    return;
  }
  if (fullName.length < 2) {
    res.status(400).json({ error: 'Technician full name is required.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const badgeCode = `TECH-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'technician', 1, ?, ?)`
    ).run(id, email, hashPassword(password), fullName, phone, now, now);

    db.prepare(
      `INSERT INTO technicians (user_id, badge_code, specialization, service_locality, availability)
       VALUES (?, ?, ?, ?, 'available')`
    ).run(id, badgeCode, specialization, serviceLocality);
  })();

  res.status(201).json({
    technician: {
      id,
      email,
      full_name: fullName,
      phone,
      badge_code: badgeCode,
      specialization,
      service_locality: serviceLocality,
      availability: 'available',
    },
  });
});

adminRouter.patch('/technicians/:id', (req, res) => {
  const techId = req.params.id;
  const availability = req.body?.availability;
  const serviceLocality =
    typeof req.body?.serviceLocality === 'string' ? req.body.serviceLocality.trim().slice(0, 120) : undefined;
  const isActive = typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : undefined;

  const tech = db.prepare('SELECT user_id FROM technicians WHERE user_id = ?').get(techId);
  if (!tech) {
    res.status(404).json({ error: 'Technician not found.' });
    return;
  }

  if (availability && ['available', 'busy', 'off_duty'].includes(availability)) {
    db.prepare('UPDATE technicians SET availability = ? WHERE user_id = ?').run(availability, techId);
  }
  if (serviceLocality) {
    db.prepare('UPDATE technicians SET service_locality = ? WHERE user_id = ?').run(
      serviceLocality,
      techId
    );
  }
  if (isActive !== undefined) {
    db.prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?').run(
      isActive,
      new Date().toISOString(),
      techId
    );
  }

  res.json({ ok: true });
});

adminRouter.get('/technicians/:id/history', (req, res) => {
  const techId = req.params.id;
  const assignments = db
    .prepare(
      `SELECT a.id, a.status, a.notes, a.assigned_at, a.updated_at, a.completed_at,
              c.complaint_code, c.title, c.locality, c.status as complaint_status
       FROM assignments a
       JOIN complaints c ON c.id = a.complaint_id
       WHERE a.technician_id = ?
       ORDER BY a.assigned_at DESC
       LIMIT 50`
    )
    .all(techId);

  res.json({ assignments });
});

adminRouter.get('/senior-authorities', (_req, res) => {
  const authorities = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.is_active, u.created_at,
              sa.designation, sa.jurisdiction
       FROM users u
       JOIN senior_authorities sa ON sa.user_id = u.id
       WHERE u.role = 'senior_authority'
       ORDER BY u.created_at DESC`
    )
    .all();

  res.json({ seniorAuthorities: authorities });
});

adminRouter.post('/senior-authorities', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 120) : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '';
  const designation =
    typeof req.body?.designation === 'string' && req.body.designation.trim()
      ? req.body.designation.trim().slice(0, 120)
      : 'Chief Grid Escalation Officer';
  const jurisdiction =
    typeof req.body?.jurisdiction === 'string' && req.body.jurisdiction.trim()
      ? req.body.jurisdiction.trim().slice(0, 120)
      : 'All Service Zones';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid senior authority email is required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
    return;
  }
  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'senior_authority', 1, ?, ?)`
    ).run(id, email, hashPassword(password), fullName, phone, now, now);

    db.prepare(
      `INSERT INTO senior_authorities (user_id, designation, jurisdiction, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(id, designation, jurisdiction, now);
  })();

  res.status(201).json({
    seniorAuthority: {
      id,
      email,
      full_name: fullName,
      phone,
      designation,
      jurisdiction,
      is_active: 1,
      created_at: now,
    },
  });
});

adminRouter.patch('/senior-authorities/:id', (req, res) => {
  const userId = req.params.id;
  const isActive = typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : undefined;
  const designation =
    typeof req.body?.designation === 'string' ? req.body.designation.trim().slice(0, 120) : undefined;
  const jurisdiction =
    typeof req.body?.jurisdiction === 'string' ? req.body.jurisdiction.trim().slice(0, 120) : undefined;

  const existing = db.prepare('SELECT user_id FROM senior_authorities WHERE user_id = ?').get(userId);
  if (!existing) {
    res.status(404).json({ error: 'Senior Authority account not found.' });
    return;
  }

  if (isActive !== undefined) {
    db.prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?').run(
      isActive,
      new Date().toISOString(),
      userId
    );
  }
  if (designation) {
    db.prepare('UPDATE senior_authorities SET designation = ? WHERE user_id = ?').run(designation, userId);
  }
  if (jurisdiction) {
    db.prepare('UPDATE senior_authorities SET jurisdiction = ? WHERE user_id = ?').run(jurisdiction, userId);
  }

  res.json({ ok: true });
});

adminRouter.post('/complaints/:id/verify', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const decision = req.body?.decision === 'reject' ? 'rejected' : 'verified';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 600) : '';

  const complaint = db
    .prepare('SELECT id, complaint_code, resident_id, status, locality FROM complaints WHERE id = ?')
    .get(complaintId) as
    | { id: string; complaint_code: string; resident_id: string; status: string; locality: string }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  if (complaint.status !== 'pending' && !(decision === 'rejected' && complaint.status === 'verified')) {
    res.status(400).json({
      error: `Cannot ${decision} a complaint currently in status "${complaint.status}".`,
    });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET status = ?, admin_notes = CASE WHEN ? != '' THEN ? ELSE admin_notes END, updated_at = ?
       WHERE id = ?`
    ).run(decision, notes, notes, now, complaintId);

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'admin', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      decision,
      req.user!.id,
      req.user!.fullName,
      notes || (decision === 'verified' ? 'Complaint verified by administrator.' : 'Complaint rejected by administrator.'),
      now
    );

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'complaint_verified', '/resident/complaints', 0, ?)`
    ).run(
      crypto.randomUUID(),
      complaint.resident_id,
      decision === 'verified'
        ? `Complaint Verified: ${complaint.complaint_code}`
        : `Complaint Closed: ${complaint.complaint_code}`,
      decision === 'verified'
        ? `Your outage report in ${complaint.locality} has been verified and queued for technician dispatch.`
        : `Your outage report ${complaint.complaint_code} was closed by an administrator.${notes ? ' Reason: ' + notes : ''}`,
      now
    );
  })();

  res.json({ ok: true, status: decision });
});

adminRouter.post('/complaints/:id/assign', (req: AuthenticatedRequest, res) => {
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

    // IMPORTANT: Never reset reported_at or escalation_deadline on technician assignment/reassignment
    db.prepare(
      `UPDATE complaints
       SET status = 'assigned', assigned_technician_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(tech.id, now, complaintId);

    syncEscalationHistoryTechnician(complaintId, tech.id, tech.full_name);

    const histRow = db
      .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
      .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

    if (histRow) {
      db.prepare(
        `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, 'admin', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        histRow.id,
        complaintId,
        req.user!.id,
        req.user!.fullName,
        isReassignment ? 'technician_reassigned' : 'technician_assigned',
        `${isReassignment ? 'Reassigned' : 'Assigned'} to ${tech.full_name}.${notes ? ' Notes: ' + notes : ''}`,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, 'assigned', ?, ?, 'admin', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      req.user!.id,
      req.user!.fullName,
      notes || `${isReassignment ? 'Reassigned' : 'Assigned'} to technician ${tech.full_name}.`,
      now
    );

    if (previousTechId && previousTechId !== tech.id) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'technician_reassigned', '/technician/tasks', 0, ?)`
      ).run(
        crypto.randomUUID(),
        previousTechId,
        `Task Reassigned: ${complaint.complaint_code}`,
        `Complaint ${complaint.complaint_code} in ${complaint.locality} has been reassigned to ${tech.full_name}.`,
        now
      );
    }

    // Notify New Technician
    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, '/technician/tasks', 0, ?)`
    ).run(
      crypto.randomUUID(),
      tech.id,
      isReassignment
        ? `Reassigned Task: ${complaint.complaint_code}`
        : `New Outage Assignment: ${complaint.complaint_code}`,
      `You have been assigned to an outage in ${complaint.locality}.${notes ? ' Notes: ' + notes : ''}`,
      isReassignment ? 'reassignment' : 'new_assignment',
      now
    );

    // Notify Resident
    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'technician_assigned', '/resident/complaints', 0, ?)`
    ).run(
      crypto.randomUUID(),
      complaint.resident_id,
      `Technician Assigned: ${complaint.complaint_code}`,
      `Technician ${tech.full_name} has been assigned to investigate your outage report in ${complaint.locality}.`,
      now
    );

    if (complaint.escalation_status === 'escalated') {
      const seniorAuthorities = db
        .prepare("SELECT id FROM users WHERE role = 'senior_authority' AND is_active = 1")
        .all() as Array<{ id: string }>;
      for (const sa of seniorAuthorities) {
        db.prepare(
          `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
           VALUES (?, ?, ?, ?, 'technician_reassigned', '/senior/escalations', 0, ?)`
        ).run(
          crypto.randomUUID(),
          sa.id,
          `Escalated Task Reassigned: ${complaint.complaint_code}`,
          `Administrator ${req.user!.fullName} ${isReassignment ? 'reassigned' : 'assigned'} ${complaint.complaint_code} (${complaint.locality}) to ${tech.full_name}.`,
          now
        );
      }
    }
  })();

  res.json({ ok: true, status: 'assigned', technicianName: tech.full_name });
});

adminRouter.post('/complaints/:id/confirm-resolution', (req: AuthenticatedRequest, res) => {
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

  if (!['restoration_reported', 'in_progress'].includes(complaint.status)) {
    res.status(400).json({
      error: `Cannot confirm resolution from status "${complaint.status}". Technician restoration report or active repair required.`,
    });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET status = 'resolved',
           admin_notes = CASE WHEN ? != '' THEN ? ELSE admin_notes END,
           resolved_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(notes, notes, now, now, complaintId);

    syncEscalationOnResolution(complaintId, now, 'resolved');

    if (complaint.escalation_status === 'escalated') {
      const histRow = db
        .prepare('SELECT id FROM escalation_history WHERE complaint_id = ? AND cycle_number = ?')
        .get(complaintId, complaint.sla_cycle) as { id: string } | undefined;

      if (histRow) {
        db.prepare(
          `INSERT INTO escalation_actions (id, escalation_history_id, complaint_id, actor_id, actor_name, actor_role, action_type, details, created_at)
           VALUES (?, ?, ?, ?, ?, 'admin', 'resolved', ?, ?)`
        ).run(
          crypto.randomUUID(),
          histRow.id,
          complaintId,
          req.user!.id,
          req.user!.fullName,
          notes || 'Administrator verified restoration and marked escalated complaint resolved.',
          now
        );
      }

      const seniorAuthorities = db
        .prepare("SELECT id FROM users WHERE role = 'senior_authority' AND is_active = 1")
        .all() as Array<{ id: string }>;
      for (const sa of seniorAuthorities) {
        db.prepare(
          `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
           VALUES (?, ?, ?, ?, 'escalated_resolved', '/senior/history', 0, ?)`
        ).run(
          crypto.randomUUID(),
          sa.id,
          `Escalated Complaint Resolved: ${complaint.complaint_code}`,
          `Administrator ${req.user!.fullName} confirmed resolution for escalated complaint ${complaint.complaint_code} (${complaint.locality}).`,
          now
        );
      }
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
        `Resolution Confirmed: ${complaint.complaint_code}`,
        `Administrator confirmed restoration for ${complaint.complaint_code} (${complaint.locality}).`,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, ?, 'resolved', ?, ?, 'admin', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      complaint.status,
      req.user!.id,
      req.user!.fullName,
      notes || 'Power restoration verified and complaint marked resolved.',
      now
    );

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'restoration_update', '/resident/complaints', 0, ?)`
    ).run(
      crypto.randomUUID(),
      complaint.resident_id,
      `Power Restored & Confirmed: ${complaint.complaint_code}`,
      `Your outage complaint in ${complaint.locality} has been confirmed as resolved.${notes ? ' Note: ' + notes : ''}`,
      now
    );
  })();

  res.json({ ok: true, status: 'resolved' });
});

adminRouter.post('/complaints/:id/reopen', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 600) : '';

  if (reason.length < 5) {
    res.status(400).json({ error: 'Please provide a reason (at least 5 characters) to reopen this complaint.' });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, resident_id, status, locality, sla_cycle, escalation_status
       FROM complaints WHERE id = ?`
    )
    .get(complaintId) as
    | {
        id: string;
        complaint_code: string;
        resident_id: string;
        status: string;
        locality: string;
        sla_cycle: number;
        escalation_status: string;
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  if (complaint.status !== 'resolved') {
    res.status(400).json({ error: 'Only resolved complaints can be reopened.' });
    return;
  }

  const now = new Date().toISOString();
  const nextCycle = (complaint.sla_cycle || 1) + 1;
  const newDeadline = calculateEscalationDeadline(now);

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET status = 'verified',
           resolved_at = NULL,
           resolution_timestamp = NULL,
           escalation_status = 'within_sla',
           escalation_deadline = ?,
           approaching_notified_at = NULL,
           escalation_notified_at = NULL,
           sla_cycle = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(newDeadline, nextCycle, now, complaintId);

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, 'resolved', 'verified', ?, ?, 'admin', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      req.user!.id,
      req.user!.fullName,
      `Reopened (SLA Cycle #${nextCycle}): ${reason}`,
      now
    );

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
       VALUES (?, ?, ?, ?, 'status_update', '/resident/complaints', 0, ?)`
    ).run(
      crypto.randomUUID(),
      complaint.resident_id,
      `Complaint Reopened: ${complaint.complaint_code}`,
      `Your complaint in ${complaint.locality} was reopened for follow-up inspection: ${reason}`,
      now
    );
  })();

  res.json({ ok: true, status: 'verified', slaCycle: nextCycle, escalationDeadline: newDeadline });
});

adminRouter.post('/complaints/:id/request-evidence', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 600) : '';

  if (notes.length < 5) {
    res.status(400).json({
      error: 'Please provide specific feedback explaining what additional repair evidence is needed.',
    });
    return;
  }

  const complaint = db
    .prepare(
      `SELECT id, complaint_code, resident_id, status, locality, assigned_technician_id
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
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  if (complaint.status !== 'restoration_reported') {
    res.status(400).json({
      error: 'Additional evidence can only be requested when restoration has been reported.',
    });
    return;
  }

  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE complaints
       SET status = 'in_progress', admin_notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(notes, now, complaintId);

    if (complaint.assigned_technician_id) {
      db.prepare(
        `UPDATE assignments
         SET status = 'in_progress', notes = ?, updated_at = ?
         WHERE complaint_id = ? AND technician_id = ? AND status != 'reassigned'`
      ).run(notes, now, complaintId, complaint.assigned_technician_id);

      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'task_update', '/technician/tasks', 0, ?)`
      ).run(
        crypto.randomUUID(),
        complaint.assigned_technician_id,
        `Additional Evidence Requested: ${complaint.complaint_code}`,
        `Administrator requested additional repair evidence for ${complaint.complaint_code} (${complaint.locality}): ${notes}`,
        now
      );
    }

    db.prepare(
      `INSERT INTO status_history (id, complaint_id, previous_status, new_status, changed_by, changed_by_name, changed_by_role, notes, created_at)
       VALUES (?, ?, 'restoration_reported', 'in_progress', ?, ?, 'admin', ?, ?)`
    ).run(
      crypto.randomUUID(),
      complaintId,
      req.user!.id,
      req.user!.fullName,
      `Additional repair evidence requested: ${notes}`,
      now
    );
  })();

  res.json({ ok: true, status: 'in_progress' });
});

adminRouter.patch('/complaints/:id/notes', (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const adminNotes =
    typeof req.body?.adminNotes === 'string' ? req.body.adminNotes.trim().slice(0, 1000) : '';
  const priority = typeof req.body?.priority === 'string' ? req.body.priority.trim() : undefined;

  const existing = db.prepare('SELECT id FROM complaints WHERE id = ?').get(complaintId);
  if (!existing) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  db.prepare(
    `UPDATE complaints
     SET admin_notes = ?,
         priority = COALESCE(?, priority),
         updated_at = ?
     WHERE id = ?`
  ).run(
    adminNotes,
    priority && ['low', 'medium', 'high', 'critical'].includes(priority) ? priority : null,
    new Date().toISOString(),
    complaintId
  );

  res.json({ ok: true });
});

// AI-Based Outage Detection & Incidents
adminRouter.get('/incidents', (_req, res) => {
  const incidents = db
    .prepare(
      `SELECT oi.*, u.full_name as verified_by_name
       FROM outage_incidents oi
       LEFT JOIN users u ON u.id = oi.verified_by
       ORDER BY oi.latest_report_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const enriched = incidents.map((inc) => {
    const linkedComplaints = db
      .prepare(
        `SELECT c.id, c.complaint_code, c.title, c.locality, c.status, c.priority,
                c.reported_at, ir.distance_meters
         FROM incident_reports ir
         JOIN complaints c ON c.id = ir.complaint_id
         WHERE ir.incident_id = ?
         ORDER BY c.reported_at DESC`
      )
      .all(inc.id);
    return { ...inc, linkedComplaints };
  });

  res.json({ incidents: enriched });
});

adminRouter.post('/incidents/cluster', (_req, res) => {
  const summary = runOutageClustering();
  res.json({ summary });
});

adminRouter.post('/incidents/:id/analyze', async (req, res) => {
  const incidentId = req.params.id;
  const incident = db
    .prepare('SELECT * FROM outage_incidents WHERE id = ?')
    .get(incidentId) as
    | {
        id: string;
        incident_code: string;
        locality: string;
        complaint_count: number;
        evidence_level: string;
        first_report_at: string;
        latest_report_at: string;
      }
    | undefined;

  if (!incident) {
    res.status(404).json({ error: 'Incident not found.' });
    return;
  }

  const complaints = db
    .prepare(
      `SELECT c.complaint_code as code, c.title, c.description, c.reported_at as reportedAt,
              w.weather_summary as weatherSummary, w.risk_level as weatherRisk
       FROM incident_reports ir
       JOIN complaints c ON c.id = ir.complaint_id
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       WHERE ir.incident_id = ?
       ORDER BY c.reported_at DESC`
    )
    .all(incidentId) as Array<{
    code: string;
    title: string;
    description: string;
    reportedAt: string;
    weatherSummary?: string;
    weatherRisk?: string;
  }>;

  try {
    const analysis = await analyzeIncidentWithGemini({
      incidentCode: incident.incident_code,
      locality: incident.locality,
      complaintCount: incident.complaint_count,
      evidenceLevel: incident.evidence_level,
      firstReportAt: incident.first_report_at,
      latestReportAt: incident.latest_report_at,
      complaints,
    });

    db.prepare(
      `UPDATE outage_incidents
       SET ai_summary = ?, ai_recommendations = ?, ai_disclaimer = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      analysis.summary,
      JSON.stringify(analysis.recommendedActions),
      analysis.disclaimer,
      new Date().toISOString(),
      incidentId
    );

    res.json({ analysis });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI analysis failed.';
    res.status(502).json({ error: msg });
  }
});

adminRouter.post('/incidents/:id/status', (req: AuthenticatedRequest, res) => {
  const incidentId = req.params.id;
  const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
  if (!['under_review', 'confirmed', 'resolved', 'dismissed'].includes(status)) {
    res.status(400).json({ error: 'Invalid incident status.' });
    return;
  }

  const exists = db.prepare('SELECT id FROM outage_incidents WHERE id = ?').get(incidentId);
  if (!exists) {
    res.status(404).json({ error: 'Incident not found.' });
    return;
  }

  db.prepare(
    `UPDATE outage_incidents
     SET status = ?,
         verified_by = CASE WHEN ? IN ('confirmed', 'dismissed', 'resolved') THEN ? ELSE verified_by END,
         updated_at = ?
     WHERE id = ?`
  ).run(status, status, req.user!.id, new Date().toISOString(), incidentId);

  res.json({ ok: true, status });
});

// Weather Risk Monitoring
adminRouter.get('/weather', (_req, res) => {
  const recentWeather = db
    .prepare(
      `SELECT * FROM weather_records
       ORDER BY fetched_at DESC
       LIMIT 50`
    )
    .all();

  const localityComparison = db
    .prepare(
      `SELECT c.locality,
              COUNT(c.id) as total_complaints,
              SUM(CASE WHEN c.status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as active_complaints,
              MAX(w.risk_level) as latest_risk_level,
              AVG(w.precipitation_mm) as avg_precip_mm,
              AVG(w.wind_speed_kmh) as avg_wind_kmh
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       GROUP BY c.locality
       ORDER BY active_complaints DESC, total_complaints DESC
       LIMIT 30`
    )
    .all();

  res.json({
    recentWeather,
    localityComparison,
    disclaimer: WEATHER_DISCLAIMER,
  });
});

// External Utility Provider Adapter
adminRouter.get('/utility', (_req, res) => {
  const status = utilityAdapter.getStatus();
  const outages = db
    .prepare('SELECT * FROM provider_outages ORDER BY fetched_at DESC LIMIT 50')
    .all();
  const logs = db
    .prepare('SELECT * FROM provider_sync_logs ORDER BY synced_at DESC LIMIT 20')
    .all();

  res.json({ status, outages, logs });
});

adminRouter.post('/utility/sync', async (_req, res) => {
  const result = await utilityAdapter.syncOutages();
  res.json(result);
});

// Reports & Analytics
adminRouter.get('/analytics', (req, res) => {
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (dateFrom) {
    conditions.push('c.reported_at >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('c.reported_at <= ?');
    params.push(`${dateTo}T23:59:59.999Z`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const overTime = db
    .prepare(
      `SELECT substr(c.reported_at, 1, 10) as date,
              COUNT(*) as total,
              SUM(CASE WHEN c.status = 'resolved' THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN c.status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as active
       FROM complaints c
       ${whereClause}
       GROUP BY substr(c.reported_at, 1, 10)
       ORDER BY date ASC`
    )
    .all(...params);

  const byLocality = db
    .prepare(
      `SELECT c.locality,
              COUNT(*) as total,
              SUM(CASE WHEN c.status = 'resolved' THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN c.status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as active
       FROM complaints c
       ${whereClause}
       GROUP BY c.locality
       ORDER BY total DESC
       LIMIT 15`
    )
    .all(...params);

  const resolutionStats = db
    .prepare(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as active,
        AVG(
          CASE WHEN resolved_at IS NOT NULL
          THEN (julianday(resolved_at) - julianday(reported_at)) * 24.0
          ELSE NULL END
        ) as avgResolutionHours
       FROM complaints c
       ${whereClause}`
    )
    .get(...params) as {
    total: number;
    resolved: number | null;
    active: number | null;
    avgResolutionHours: number | null;
  };

  const technicianWorkload = db
    .prepare(
      `SELECT u.full_name as name, t.badge_code as badge, t.availability,
              t.completed_count as completed,
              (SELECT COUNT(*) FROM complaints c WHERE c.assigned_technician_id = u.id AND c.status IN ('assigned', 'in_progress')) as active
       FROM users u
       JOIN technicians t ON t.user_id = u.id
       WHERE u.role = 'technician' AND u.is_active = 1
       ORDER BY active DESC, completed DESC`
    )
    .all();

  const weatherCorrelation = db
    .prepare(
      `SELECT COALESCE(w.risk_level, 'Unavailable') as riskLevel,
              COUNT(c.id) as complaintCount
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       ${whereClause}
       GROUP BY COALESCE(w.risk_level, 'Unavailable')
       ORDER BY complaintCount DESC`
    )
    .all(...params);

  res.json({
    overTime,
    byLocality,
    summary: {
      total: resolutionStats.total || 0,
      resolved: resolutionStats.resolved || 0,
      active: resolutionStats.active || 0,
      avgResolutionHours:
        resolutionStats.avgResolutionHours !== null
          ? Number(resolutionStats.avgResolutionHours.toFixed(2))
          : null,
    },
    technicianWorkload,
    weatherCorrelation,
    correlationNote:
      'Weather patterns and complaint counts reflect observed operational correlations rather than proven electrical root causes.',
  });
});

adminRouter.get('/analytics/export', (req, res) => {
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (dateFrom) {
    conditions.push('c.reported_at >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('c.reported_at <= ?');
    params.push(`${dateTo}T23:59:59.999Z`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT c.complaint_code, c.title, c.locality, c.address, c.latitude, c.longitude,
              c.status, c.priority, c.reported_at, c.resolved_at,
              w.risk_level as weather_risk, w.temperature_c, w.precipitation_mm, w.wind_speed_kmh,
              tech.full_name as technician_name
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       ${whereClause}
       ORDER BY c.reported_at DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const headers = [
    'Complaint Code',
    'Title',
    'Locality',
    'Address',
    'Latitude',
    'Longitude',
    'Status',
    'Priority',
    'Reported At',
    'Resolved At',
    'Weather Risk',
    'Temperature C',
    'Precipitation mm',
    'Wind Speed km/h',
    'Assigned Technician',
  ];

  const escapeCsv = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const csvLines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.complaint_code,
        r.title,
        r.locality,
        r.address,
        r.latitude,
        r.longitude,
        r.status,
        r.priority,
        r.reported_at,
        r.resolved_at,
        r.weather_risk,
        r.temperature_c,
        r.precipitation_mm,
        r.wind_speed_kmh,
        r.technician_name,
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="powerconnect-outage-report.csv"');
  res.send(csvLines.join('\n'));
});

// Configurable System Settings
adminRouter.get('/settings', (_req, res) => {
  res.json({
    settings: {
      cluster_radius_meters: getSetting('cluster_radius_meters', '1200'),
      cluster_time_window_hours: getSetting('cluster_time_window_hours', '12'),
      cluster_min_points: getSetting('cluster_min_points', '2'),
      weather_high_rain_mm: getSetting('weather_high_rain_mm', '10'),
      weather_moderate_rain_mm: getSetting('weather_moderate_rain_mm', '2.5'),
      weather_high_wind_kmh: getSetting('weather_high_wind_kmh', '45'),
      weather_moderate_wind_kmh: getSetting('weather_moderate_wind_kmh', '25'),
      evidence_max_image_mb: getSetting('evidence_max_image_mb', '5'),
      evidence_max_images_per_complaint: getSetting('evidence_max_images_per_complaint', '5'),
      evidence_max_video_mb: getSetting('evidence_max_video_mb', '25'),
      evidence_max_videos_per_complaint: getSetting('evidence_max_videos_per_complaint', '2'),
    },
  });
});

adminRouter.put('/settings', (req, res) => {
  const allowedKeys = [
    'cluster_radius_meters',
    'cluster_time_window_hours',
    'cluster_min_points',
    'weather_high_rain_mm',
    'weather_moderate_rain_mm',
    'weather_high_wind_kmh',
    'weather_moderate_wind_kmh',
    'evidence_max_image_mb',
    'evidence_max_images_per_complaint',
    'evidence_max_video_mb',
    'evidence_max_videos_per_complaint',
  ];

  const incoming = req.body?.settings;
  if (!incoming || typeof incoming !== 'object') {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }

  for (const key of allowedKeys) {
    const val = Number((incoming as Record<string, unknown>)[key]);
    if (Number.isFinite(val) && val > 0 && val <= 100000) {
      setSetting(key, String(val));
    }
  }

  res.json({ ok: true });
});

adminRouter.get('/escalations/management', (_req, res) => {
  res.json(getEscalationManagementData());
});

adminRouter.post('/dev/complaints/:id/simulate-sla', (req, res) => {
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
    res.status(400).json({
      error: 'Invalid simulation mode. Use approaching_24h, overdue_48h, or fast_forward_seconds.',
    });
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
