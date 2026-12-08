import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';
import {
  checkDuplicateSubmission,
  runOutageClustering,
} from '../services/clustering.ts';
import { calculateEscalationDeadline } from '../services/escalation.ts';
import { WEATHER_DISCLAIMER, fetchAndStoreWeather } from '../services/weather.ts';

export const complaintsRouter = Router();

function validateImageDataUrl(dataUrl: string): {
  valid: boolean;
  mimeType?: string;
  buffer?: Buffer;
  error?: string;
} {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return {
      valid: false,
      error: 'Unsupported image format. Only PNG, JPEG, and WebP images are permitted.',
    };
  }
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return {
      valid: false,
      error: 'Image file must be non-empty and under 2 MB.',
    };
  }

  // Magic-byte verification
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    return {
      valid: false,
      error: 'File content does not match declared image type.',
    };
  }

  return { valid: true, mimeType, buffer };
}

complaintsRouter.post('/weather/check', requireAuth, async (req, res) => {
  const lat = Number(req.body?.latitude);
  const lng = Number(req.body?.longitude);
  const locality =
    typeof req.body?.locality === 'string' ? req.body.locality.trim().slice(0, 120) : '';

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required.' });
    return;
  }

  const weather = await fetchAndStoreWeather(lat, lng, locality);
  res.json({ weather });
});

complaintsRouter.get('/weather/alerts', requireAuth, (_req, res) => {
  const records = db
    .prepare(
      `SELECT id, latitude, longitude, locality, temperature_c, precipitation_mm,
              rain_forecast_mm, wind_speed_kmh, wind_gusts_kmh, weather_code,
              thunderstorm_indicator, weather_summary, risk_level, risk_explanation,
              source, fetched_at
       FROM weather_records
       ORDER BY fetched_at DESC
       LIMIT 40`
    )
    .all();

  res.json({
    records,
    disclaimer: WEATHER_DISCLAIMER,
  });
});

complaintsRouter.post(
  '/complaints',
  requireAuth,
  requireRole('resident', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 150) : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 2000) : '';
    const locality =
      typeof req.body?.locality === 'string' ? req.body.locality.trim().slice(0, 120) : '';
    const address =
      typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 250) : '';
    const lat = Number(req.body?.latitude);
    const lng = Number(req.body?.longitude);
    const requestedPriority =
      typeof req.body?.priority === 'string' ? req.body.priority.trim() : 'medium';
    const priority = ['low', 'medium', 'high', 'critical'].includes(requestedPriority)
      ? requestedPriority
      : 'medium';
    const imageDataUrl =
      typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';

    if (title.length < 3) {
      res.status(400).json({ error: 'Complaint title must be at least 3 characters.' });
      return;
    }
    if (description.length < 10) {
      res.status(400).json({ error: 'Detailed description must be at least 10 characters.' });
      return;
    }
    if (locality.length < 2 || address.length < 3) {
      res.status(400).json({ error: 'Locality and street address are required.' });
      return;
    }
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Invalid geographical coordinates.' });
      return;
    }

    const dup = checkDuplicateSubmission(req.user!.id, lat, lng);
    if (dup.isDuplicate) {
      res.status(409).json({
        error: `A recent active complaint (${dup.existingCode}) was already submitted from this exact location within the last 30 minutes.`,
      });
      return;
    }

    let attachmentId: string | null = null;
    let validatedAttachment: { mimeType: string; buffer: Buffer } | null = null;
    if (imageDataUrl.length > 0) {
      const check = validateImageDataUrl(imageDataUrl);
      if (!check.valid || !check.mimeType || !check.buffer) {
        res.status(400).json({ error: check.error || 'Invalid image attachment.' });
        return;
      }
      attachmentId = crypto.randomUUID();
      validatedAttachment = { mimeType: check.mimeType, buffer: check.buffer };
    }

    // Fetch real weather context at time of reporting (graceful fallback if unavailable)
    const weather = await fetchAndStoreWeather(lat, lng, locality);

    const complaintId = crypto.randomUUID();
    const complaintCode = `PC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const escalationDeadline = calculateEscalationDeadline(now);

    db.transaction(() => {
      if (attachmentId && validatedAttachment) {
        db.prepare(
          `INSERT INTO complaint_attachments (id, resident_id, mime_type, size_bytes, data, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          attachmentId,
          req.user!.id,
          validatedAttachment.mimeType,
          validatedAttachment.buffer.length,
          validatedAttachment.buffer,
          now
        );
      }

      db.prepare(
        `INSERT INTO complaints (
          id, complaint_code, resident_id, title, description, latitude, longitude,
          locality, address, status, priority, attachment_id, weather_record_id,
          reported_at, updated_at, escalation_deadline, escalation_status, sla_cycle
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, 'within_sla', 1)`
      ).run(
        complaintId,
        complaintCode,
        req.user!.id,
        title,
        description,
        lat,
        lng,
        locality,
        address,
        priority,
        attachmentId,
        weather.id,
        now,
        now,
        escalationDeadline
      );

      db.prepare(
        `INSERT INTO status_history (
          id, complaint_id, previous_status, new_status, changed_by, changed_by_name,
          changed_by_role, notes, created_at
        ) VALUES (?, ?, NULL, 'pending', ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        complaintId,
        req.user!.id,
        req.user!.fullName,
        req.user!.role,
        'Complaint submitted by resident.',
        now
      );

      // Resident confirmation notification
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'complaint_submitted', '/resident/complaints', 0, ?)`
      ).run(
        crypto.randomUUID(),
        req.user!.id,
        `Outage Report Submitted: ${complaintCode}`,
        `Your report "${title}" in ${locality} has been logged and is pending review.`,
        now
      );

      // Admin alerts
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
          priority === 'critical' || priority === 'high'
            ? `High-Priority Outage: ${complaintCode}`
            : `New Outage Complaint: ${complaintCode}`,
          `${title} reported in ${locality}. Weather risk: ${weather.riskLevel}.`,
          priority === 'critical' || priority === 'high' ? 'high_priority' : 'new_complaint',
          now
        );
      }
    })();

    // Run deterministic spatial-temporal clustering
    const clusteringResult = runOutageClustering();

    const created = db
      .prepare('SELECT * FROM complaints WHERE id = ?')
      .get(complaintId);

    res.status(201).json({
      complaint: created,
      weather,
      clusteringResult,
    });
  }
);

complaintsRouter.get('/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const escalationStatus =
    typeof req.query.escalationStatus === 'string' ? req.query.escalationStatus.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const locality = typeof req.query.locality === 'string' ? req.query.locality.trim() : '';
  const priority = typeof req.query.priority === 'string' ? req.query.priority.trim() : '';
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (user.role === 'resident') {
    conditions.push('c.resident_id = ?');
    params.push(user.id);
  } else if (user.role === 'technician') {
    conditions.push('c.assigned_technician_id = ?');
    params.push(user.id);
  }

  if (status && status !== 'all') {
    conditions.push('c.status = ?');
    params.push(status);
  }
  if (escalationStatus && escalationStatus !== 'all') {
    conditions.push('c.escalation_status = ?');
    params.push(escalationStatus);
  }
  if (priority && priority !== 'all') {
    conditions.push('c.priority = ?');
    params.push(priority);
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
  if (dateFrom) {
    conditions.push('c.reported_at >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('c.reported_at <= ?');
    params.push(`${dateTo}T23:59:59.999Z`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const canSeeResidentPii = user.role === 'admin' || user.role === 'senior_authority';

  const rows = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.resident_id, c.title, c.description,
              c.latitude, c.longitude, c.locality, c.address, c.status, c.priority,
              c.attachment_id, c.weather_record_id,
              ${user.role === 'resident' ? 'NULL as admin_notes, NULL as authority_remarks' : 'c.admin_notes, c.authority_remarks'},
              c.restoration_notes,
              c.assigned_technician_id, c.incident_id, c.reported_at, c.updated_at, c.resolved_at,
              c.escalation_deadline, c.escalation_status, c.escalated_at, c.escalation_reason,
              c.assigned_authority, c.resolution_timestamp, c.sla_cycle,
              w.risk_level as weather_risk_level, w.weather_summary, w.temperature_c,
              w.precipitation_mm, w.wind_speed_kmh,
              tech.full_name as technician_name, tmeta.badge_code as technician_badge,
              ${
                canSeeResidentPii
                  ? 'res.full_name as resident_name, res.email as resident_email, res.phone as resident_phone'
                  : 'NULL as resident_name, NULL as resident_email, NULL as resident_phone'
              }
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       LEFT JOIN technicians tmeta ON tmeta.user_id = c.assigned_technician_id
       LEFT JOIN users res ON res.id = c.resident_id
       ${whereClause}
       ORDER BY c.reported_at DESC
       LIMIT 250`
    )
    .all(...params);

  res.json({ complaints: rows });
});

complaintsRouter.get('/complaints/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const complaintId = req.params.id;

  const row = db
    .prepare(
      `SELECT c.*,
              tech.full_name as technician_name, tmeta.badge_code as technician_badge,
              tmeta.specialization as technician_specialization,
              res.full_name as resident_name, res.email as resident_email, res.phone as resident_phone
       FROM complaints c
       LEFT JOIN users tech ON tech.id = c.assigned_technician_id
       LEFT JOIN technicians tmeta ON tmeta.user_id = c.assigned_technician_id
       LEFT JOIN users res ON res.id = c.resident_id
       WHERE c.id = ?`
    )
    .get(complaintId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  // Strict RBAC check
  if (user.role === 'resident' && row.resident_id !== user.id) {
    res.status(403).json({ error: 'Access denied to another resident’s complaint.' });
    return;
  }
  if (user.role === 'technician' && row.assigned_technician_id !== user.id) {
    res.status(403).json({ error: 'Access denied to unassigned complaint.' });
    return;
  }

  // Strip resident PII for non-admin non-owner (technician sees address/title/locality for field repair, not email)
  if (user.role === 'technician') {
    row.resident_email = null;
    row.admin_notes = null;
  }
  if (user.role === 'resident') {
    row.admin_notes = null;
    row.authority_remarks = null;
  }

  const weather = row.weather_record_id
    ? db.prepare('SELECT * FROM weather_records WHERE id = ?').get(row.weather_record_id)
    : null;

  const history = db
    .prepare(
      `SELECT id, previous_status, new_status, changed_by_name, changed_by_role, notes, created_at
       FROM status_history
       WHERE complaint_id = ?
       ORDER BY created_at ASC`
    )
    .all(complaintId);

  const assignments = db
    .prepare(
      `SELECT a.id, a.status, a.notes, a.assigned_at, a.updated_at, a.completed_at,
              u.full_name as technician_name, t.badge_code
       FROM assignments a
       JOIN users u ON u.id = a.technician_id
       LEFT JOIN technicians t ON t.user_id = a.technician_id
       WHERE a.complaint_id = ?
       ORDER BY a.assigned_at DESC`
    )
    .all(complaintId);

  const escalationHistory =
    user.role === 'resident'
      ? []
      : db
          .prepare(
            `SELECT * FROM escalation_history
             WHERE complaint_id = ?
             ORDER BY cycle_number DESC`
          )
          .all(complaintId);

  const escalationActions =
    user.role === 'resident'
      ? []
      : db
          .prepare(
            `SELECT id, escalation_history_id, actor_id, actor_name, actor_role, action_type, details, created_at
             FROM escalation_actions
             WHERE complaint_id = ?
             ORDER BY created_at ASC`
          )
          .all(complaintId);

  res.json({
    complaint: row,
    weather,
    history,
    assignments,
    escalationHistory,
    escalationActions,
    weatherDisclaimer: WEATHER_DISCLAIMER,
  });
});

complaintsRouter.get('/attachments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const attachment = db
    .prepare(
      `SELECT ca.id, ca.resident_id, ca.mime_type, ca.data, c.assigned_technician_id
       FROM complaint_attachments ca
       LEFT JOIN complaints c ON c.attachment_id = ca.id
       WHERE ca.id = ?`
    )
    .get(req.params.id) as
    | {
        id: string;
        resident_id: string;
        mime_type: string;
        data: Buffer;
        assigned_technician_id: string | null;
      }
    | undefined;

  if (!attachment) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }

  const user = req.user!;
  const allowed =
    user.role === 'admin' ||
    user.role === 'senior_authority' ||
    attachment.resident_id === user.id ||
    (user.role === 'technician' && attachment.assigned_technician_id === user.id);

  if (!allowed) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  res.setHeader('Content-Type', attachment.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(attachment.data);
});

complaintsRouter.get('/outages/map', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const includeResolved = req.query.includeResolved === 'true';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const locality = typeof req.query.locality === 'string' ? req.query.locality.trim() : '';
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!includeResolved) {
    conditions.push("c.status NOT IN ('resolved', 'rejected')");
  }
  if (statusFilter && statusFilter !== 'all') {
    conditions.push('c.status = ?');
    params.push(statusFilter);
  }
  if (locality && locality !== 'all') {
    conditions.push('LOWER(c.locality) LIKE ?');
    params.push(`%${locality.toLowerCase()}%`);
  }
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
      `SELECT c.id, c.complaint_code, c.resident_id, c.title, c.latitude, c.longitude,
              c.locality, c.address, c.status, c.priority, c.assigned_technician_id,
              c.reported_at, c.incident_id,
              w.risk_level as weather_risk_level, w.weather_summary, w.temperature_c,
              w.precipitation_mm, w.wind_speed_kmh, w.risk_explanation, w.fetched_at as weather_fetched_at
       FROM complaints c
       LEFT JOIN weather_records w ON w.id = c.weather_record_id
       ${whereClause}
       ORDER BY c.reported_at DESC
       LIMIT 500`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const points = rows.map((r) => {
    const isPrivileged = user.role === 'admin' || user.role === 'senior_authority';
    const isMine =
      r.resident_id === user.id ||
      (user.role === 'technician' && r.assigned_technician_id === user.id);

    if (isPrivileged) {
      return {
        id: r.id,
        complaintCode: r.complaint_code,
        title: r.title,
        latitude: r.latitude,
        longitude: r.longitude,
        locality: r.locality,
        address: r.address,
        status: r.status,
        priority: r.priority,
        reportedAt: r.reported_at,
        incidentId: r.incident_id,
        weatherRiskLevel: r.weather_risk_level,
        weatherSummary: r.weather_summary,
        temperatureC: r.temperature_c,
        precipitationMm: r.precipitation_mm,
        windSpeedKmh: r.wind_speed_kmh,
        riskExplanation: r.risk_explanation,
        isMine,
      };
    }

    // Privacy-safe representation for Residents & non-assigned Technicians
    const lat = isMine ? Number(r.latitude) : Number(Number(r.latitude).toFixed(3));
    const lng = isMine ? Number(r.longitude) : Number(Number(r.longitude).toFixed(3));

    return {
      id: r.id,
      complaintCode: isMine ? r.complaint_code : 'AREA-REPORT',
      title: isMine ? r.title : `Reported Outage in ${r.locality}`,
      latitude: lat,
      longitude: lng,
      locality: r.locality,
      address: isMine ? r.address : `${r.locality} vicinity`,
      status: r.status,
      priority: r.priority,
      reportedAt: r.reported_at,
      incidentId: r.incident_id,
      weatherRiskLevel: r.weather_risk_level,
      weatherSummary: r.weather_summary,
      temperatureC: r.temperature_c,
      precipitationMm: r.precipitation_mm,
      windSpeedKmh: r.wind_speed_kmh,
      riskExplanation: r.risk_explanation,
      isMine,
    };
  });

  const incidents = db
    .prepare(
      `SELECT id, incident_code, locality, center_lat, center_lng, radius_meters,
              complaint_count, evidence_level, status, first_report_at, latest_report_at
       FROM outage_incidents
       WHERE status IN ('potential', 'under_review', 'confirmed')
       ORDER BY latest_report_at DESC`
    )
    .all();

  const weatherPoints = db
    .prepare(
      `SELECT id, latitude, longitude, locality, temperature_c, precipitation_mm,
              rain_forecast_mm, wind_speed_kmh, wind_gusts_kmh, weather_summary,
              risk_level, risk_explanation, fetched_at
       FROM weather_records
       ORDER BY fetched_at DESC
       LIMIT 60`
    )
    .all();

  res.json({
    points,
    incidents,
    weatherPoints,
    weatherDisclaimer: WEATHER_DISCLAIMER,
  });
});
