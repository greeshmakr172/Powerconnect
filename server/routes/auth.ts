import crypto from 'crypto';
import { Router } from 'express';
import {
  type AuthenticatedRequest,
  type UserRole,
  hashPassword,
  issueAuthToken,
  requireAuth,
  safeCompareStrings,
  verifyPassword,
} from '../auth.ts';
import { db } from '../db.ts';

export const authRouter = Router();

function sanitizeEmail(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase() : '';
}

function sanitizeText(val: unknown, maxLen = 200): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function getFullProfile(userId: string) {
  const user = db
    .prepare(
      `SELECT id, email, full_name, phone, role, is_active, created_at, updated_at
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        full_name: string;
        phone: string;
        role: UserRole;
        is_active: number;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!user) return null;

  let residentProfile = null;
  let technicianProfile = null;
  let seniorAuthorityProfile = null;

  if (user.role === 'resident') {
    residentProfile =
      db
        .prepare(
          'SELECT address, locality, meter_number, default_lat, default_lng FROM residents WHERE user_id = ?'
        )
        .get(userId) ?? null;
  } else if (user.role === 'technician') {
    technicianProfile =
      db
        .prepare(
          'SELECT badge_code, specialization, service_locality, availability, current_lat, current_lng, completed_count FROM technicians WHERE user_id = ?'
        )
        .get(userId) ?? null;
  } else if (user.role === 'senior_authority') {
    seniorAuthorityProfile =
      db
        .prepare('SELECT designation, jurisdiction, created_at FROM senior_authorities WHERE user_id = ?')
        .get(userId) ?? null;
  }

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role,
    createdAt: user.created_at,
    residentProfile,
    technicianProfile,
    seniorAuthorityProfile,
  };
}

authRouter.get('/bootstrap-status', (_req, res) => {
  const adminCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as {
      cnt: number;
    }
  ).cnt;
  const passcodeConfigured = Boolean(
    process.env.ADMIN_PROVISION_PASSCODE &&
      process.env.ADMIN_PROVISION_PASSCODE.trim().length > 0
  );
  res.json({
    adminExists: adminCount > 0,
    passcodeConfigured,
    isDevelopment: process.env.NODE_ENV !== 'production',
  });
});

authRouter.post('/setup-admin', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = sanitizeText(req.body?.fullName, 120);
  const phone = sanitizeText(req.body?.phone, 40);
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'A valid email address is required.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }

  const envPasscode = (process.env.ADMIN_PROVISION_PASSCODE || '').trim();

  try {
    const result = db.transaction(() => {
      const existingAdminCount = (
        db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as {
          cnt: number;
        }
      ).cnt;

      if (envPasscode.length > 0) {
        if (!passcode || !safeCompareStrings(passcode, envPasscode)) {
          return { status: 403 as const, error: 'Invalid administrator provisioning passcode.' };
        }
      } else if (existingAdminCount > 0) {
        return {
          status: 403 as const,
          error:
            'Initial administrator is already configured. Set ADMIN_PROVISION_PASSCODE to provision additional administrators.',
        };
      }

      const emailTaken = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (emailTaken) {
        return { status: 409 as const, error: 'An account with this email already exists.' };
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)`
      ).run(id, email, passwordHash, fullName, phone, now, now);

      return { status: 201 as const, id };
    })();

    if (result.status !== 201) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const token = issueAuthToken({ id: result.id, role: 'admin' });
    const profile = getFullProfile(result.id);
    res.status(201).json({ token, user: profile });
  } catch (err) {
    console.error('Admin setup error:', err);
    res.status(500).json({ error: 'Failed to provision administrator account.' });
  }
});

authRouter.post('/register', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = sanitizeText(req.body?.fullName, 120);
  const phone = sanitizeText(req.body?.phone, 40);
  const address = sanitizeText(req.body?.address, 250);
  const locality = sanitizeText(req.body?.locality, 120);
  const meterNumber = sanitizeText(req.body?.meterNumber, 60);

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'resident', 1, ?, ?)`
      ).run(id, email, passwordHash, fullName, phone, now, now);

      db.prepare(
        `INSERT INTO residents (user_id, address, locality, meter_number)
         VALUES (?, ?, ?, ?)`
      ).run(id, address, locality, meterNumber);

      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
         VALUES (?, ?, ?, ?, 'welcome', '/resident/report', 0, ?)`
      ).run(
        crypto.randomUUID(),
        id,
        'Welcome to PowerConnect',
        'Your resident account is active. You can report outages and monitor weather risk alerts for your locality.',
        now
      );
    })();

    const token = issueAuthToken({ id, role: 'resident' });
    const user = getFullProfile(id);
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

authRouter.post('/login', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare('SELECT id, password_hash, role, is_active FROM users WHERE email = ?')
    .get(email) as
    | { id: string; password_hash: string; role: UserRole; is_active: number }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (row.is_active !== 1) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const token = issueAuthToken({ id: row.id, role: row.role });
  const user = getFullProfile(row.id);
  res.json({ token, user });
});

authRouter.post('/logout', (_req, res) => {
  res.json({ ok: true });
});

authRouter.post('/password-reset/request', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ? AND is_active = 1').get(email) as
    | { id: string }
    | undefined;

  if (!user) {
    res.json({
      message: 'If an account matches that email, a reset verification code has been issued.',
      emailServiceConfigured: false,
    });
    return;
  }

  const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const tokenHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  ).run(crypto.randomUUID(), user.id, tokenHash, expiresAt, now.toISOString());

  res.json({
    message:
      'Reset code generated. Note: Email delivery requires an external SMTP configuration; use the verification code below to complete your reset.',
    emailServiceConfigured: false,
    verificationCode: rawCode,
    expiresInMinutes: 15,
  });
});

authRouter.post('/password-reset/confirm', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  const code = sanitizeText(req.body?.code, 32).toUpperCase();
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!isValidEmail(email) || !code || newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({
      error: 'Valid email, verification code, and a new password (8-128 chars) are required.',
    });
    return;
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: string }
    | undefined;
  if (!user) {
    res.status(400).json({ error: 'Invalid verification code or email.' });
    return;
  }

  const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
  const resetRow = db
    .prepare(
      `SELECT id, expires_at, used FROM password_resets
       WHERE user_id = ? AND token_hash = ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id, tokenHash) as
    | { id: string; expires_at: string; used: number }
    | undefined;

  if (!resetRow || resetRow.used === 1 || new Date(resetRow.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Verification code is invalid or expired.' });
    return;
  }

  const newHash = hashPassword(newPassword);
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      now,
      user.id
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
  })();

  res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = getFullProfile(req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  res.json({ user });
});

authRouter.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const fullName = sanitizeText(req.body?.fullName, 120);
  const phone = sanitizeText(req.body?.phone, 40);
  const now = new Date().toISOString();

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?').run(
      fullName,
      phone,
      now,
      userId
    );

    if (req.user!.role === 'resident') {
      const address = sanitizeText(req.body?.address, 250);
      const locality = sanitizeText(req.body?.locality, 120);
      const meterNumber = sanitizeText(req.body?.meterNumber, 60);
      db.prepare(
        `INSERT INTO residents (user_id, address, locality, meter_number)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           address = excluded.address,
           locality = excluded.locality,
           meter_number = excluded.meter_number`
      ).run(userId, address, locality, meterNumber);
    } else if (req.user!.role === 'technician') {
      const serviceLocality = sanitizeText(req.body?.serviceLocality, 120);
      const specialization = sanitizeText(req.body?.specialization, 120);
      if (serviceLocality || specialization) {
        db.prepare(
          `UPDATE technicians
           SET service_locality = COALESCE(NULLIF(?, ''), service_locality),
               specialization = COALESCE(NULLIF(?, ''), specialization)
           WHERE user_id = ?`
        ).run(serviceLocality, specialization, userId);
      }
    }
  })();

  res.json({ user: getFullProfile(userId) });
});

// Public non-PII aggregate summary for landing page
authRouter.get('/public-summary', (_req, res) => {
  const stats = db
    .prepare(
      `SELECT
        COUNT(*) as totalReports,
        SUM(CASE WHEN status NOT IN ('resolved', 'rejected') THEN 1 ELSE 0 END) as activeOutages,
        SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolvedOutages
       FROM complaints`
    )
    .get() as { totalReports: number; activeOutages: number | null; resolvedOutages: number | null };

  const activeIncidents = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM outage_incidents WHERE status IN ('potential', 'under_review', 'confirmed')`
    )
    .get() as { cnt: number };

  const availableTechs = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM technicians t JOIN users u ON u.id = t.user_id WHERE u.is_active = 1 AND t.availability = 'available'`
    )
    .get() as { cnt: number };

  res.json({
    totalReports: stats.totalReports || 0,
    activeOutages: stats.activeOutages || 0,
    resolvedOutages: stats.resolvedOutages || 0,
    activeIncidents: activeIncidents.cnt || 0,
    availableTechnicians: availableTechs.cnt || 0,
  });
});
