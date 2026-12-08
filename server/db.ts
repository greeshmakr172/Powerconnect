import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
  : path.join(dataDir, 'powerconnect.db');

export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateUsersRoleConstraintIfNeeded(): void {
  const tableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql: string } | undefined;

  if (!tableRow || tableRow.sql.includes("'senior_authority'")) {
    return;
  }

  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          full_name TEXT NOT NULL,
          phone TEXT DEFAULT '',
          role TEXT NOT NULL CHECK(role IN ('resident', 'admin', 'technician', 'senior_authority')),
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO users_new (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
        SELECT id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function backfillComplaintSlaColumns(): void {
  const missingDeadlineRows = db
    .prepare(
      `SELECT id, reported_at, status, resolved_at
       FROM complaints
       WHERE escalation_deadline IS NULL OR escalation_deadline = ''`
    )
    .all() as Array<{
    id: string;
    reported_at: string;
    status: string;
    resolved_at: string | null;
  }>;

  if (missingDeadlineRows.length > 0) {
    const updateStmt = db.prepare(
      `UPDATE complaints
       SET escalation_deadline = ?,
           escalation_status = ?,
           resolution_timestamp = COALESCE(resolution_timestamp, ?)
       WHERE id = ?`
    );

    db.transaction(() => {
      for (const row of missingDeadlineRows) {
        const reportedMs = new Date(row.reported_at).getTime();
        const deadlineIso = new Date(
          (Number.isFinite(reportedMs) ? reportedMs : Date.now()) + 48 * 60 * 60 * 1000
        ).toISOString();
        const escStatus =
          row.status === 'resolved' || row.status === 'rejected' ? 'resolved' : 'within_sla';
        updateStmt.run(deadlineIso, escStatus, row.resolved_at, row.id);
      }
    })();
  }

  db.prepare(
    `UPDATE complaints
     SET resolution_timestamp = resolved_at
     WHERE resolved_at IS NOT NULL AND resolution_timestamp IS NULL`
  ).run();
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      role TEXT NOT NULL CHECK(role IN ('resident', 'admin', 'technician', 'senior_authority')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS residents (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      address TEXT DEFAULT '',
      locality TEXT DEFAULT '',
      meter_number TEXT DEFAULT '',
      default_lat REAL,
      default_lng REAL
    );

    CREATE TABLE IF NOT EXISTS technicians (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      badge_code TEXT UNIQUE NOT NULL,
      specialization TEXT NOT NULL DEFAULT 'Distribution Grid',
      service_locality TEXT NOT NULL DEFAULT 'Central Zone',
      availability TEXT NOT NULL CHECK(availability IN ('available', 'busy', 'off_duty')) DEFAULT 'available',
      current_lat REAL,
      current_lng REAL,
      completed_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS senior_authorities (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      designation TEXT NOT NULL DEFAULT 'Chief Grid Escalation Officer',
      jurisdiction TEXT NOT NULL DEFAULT 'All Zones',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaint_attachments (
      id TEXT PRIMARY KEY,
      resident_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weather_records (
      id TEXT PRIMARY KEY,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      locality TEXT DEFAULT '',
      temperature_c REAL,
      precipitation_mm REAL,
      rain_forecast_mm REAL,
      wind_speed_kmh REAL,
      wind_gusts_kmh REAL,
      weather_code INTEGER,
      thunderstorm_indicator INTEGER NOT NULL DEFAULT 0,
      weather_summary TEXT DEFAULT '',
      risk_level TEXT NOT NULL CHECK(risk_level IN ('Low Risk', 'Moderate Risk', 'High Risk', 'Unavailable')),
      risk_explanation TEXT NOT NULL,
      source TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outage_incidents (
      id TEXT PRIMARY KEY,
      incident_code TEXT UNIQUE NOT NULL,
      locality TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      radius_meters REAL NOT NULL,
      complaint_count INTEGER NOT NULL DEFAULT 0,
      evidence_level TEXT NOT NULL CHECK(evidence_level IN ('low', 'moderate', 'high', 'critical')),
      status TEXT NOT NULL CHECK(status IN ('potential', 'under_review', 'confirmed', 'resolved', 'dismissed')) DEFAULT 'potential',
      ai_summary TEXT DEFAULT '',
      ai_recommendations TEXT DEFAULT '',
      ai_disclaimer TEXT NOT NULL DEFAULT 'AI-assisted summary of clustered resident reports. Does not independently confirm an electrical grid outage.',
      first_report_at TEXT NOT NULL,
      latest_report_at TEXT NOT NULL,
      verified_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      complaint_code TEXT UNIQUE NOT NULL,
      resident_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      locality TEXT NOT NULL,
      address TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'verified', 'assigned', 'in_progress', 'restoration_reported', 'resolved', 'rejected')) DEFAULT 'pending',
      priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high', 'critical')) DEFAULT 'medium',
      attachment_id TEXT REFERENCES complaint_attachments(id),
      weather_record_id TEXT REFERENCES weather_records(id),
      admin_notes TEXT DEFAULT '',
      restoration_notes TEXT DEFAULT '',
      assigned_technician_id TEXT REFERENCES users(id),
      incident_id TEXT REFERENCES outage_incidents(id),
      reported_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT,
      escalation_deadline TEXT,
      escalation_status TEXT NOT NULL DEFAULT 'within_sla',
      escalated_at TEXT,
      escalation_reason TEXT DEFAULT '',
      assigned_authority TEXT REFERENCES users(id),
      authority_remarks TEXT DEFAULT '',
      resolution_timestamp TEXT,
      approaching_notified_at TEXT,
      escalation_notified_at TEXT,
      escalated_priority_before TEXT,
      sla_cycle INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS incident_reports (
      incident_id TEXT NOT NULL REFERENCES outage_incidents(id) ON DELETE CASCADE,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      distance_meters REAL NOT NULL,
      PRIMARY KEY (incident_id, complaint_id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      technician_id TEXT NOT NULL REFERENCES users(id),
      assigned_by TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('assigned', 'acknowledged', 'in_progress', 'restoration_reported', 'completed', 'reassigned')) DEFAULT 'assigned',
      notes TEXT DEFAULT '',
      assigned_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS status_history (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by TEXT NOT NULL REFERENCES users(id),
      changed_by_name TEXT NOT NULL,
      changed_by_role TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      link TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS provider_outages (
      id TEXT PRIMARY KEY,
      external_id TEXT UNIQUE NOT NULL,
      provider_name TEXT NOT NULL,
      affected_area TEXT NOT NULL,
      status TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      customers_affected INTEGER,
      fetched_at TEXT NOT NULL,
      raw_source TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS provider_sync_logs (
      id TEXT PRIMARY KEY,
      provider_name TEXT NOT NULL,
      status TEXT NOT NULL,
      records_received INTEGER NOT NULL DEFAULT 0,
      error_message TEXT DEFAULT '',
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS repair_evidence (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      technician_id TEXT NOT NULL REFERENCES users(id),
      category TEXT NOT NULL CHECK(category IN ('before_repair', 'after_repair', 'completion_video')),
      file_name TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      description TEXT DEFAULT '',
      completion_notes TEXT DEFAULT '',
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS escalation_history (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      complaint_code TEXT NOT NULL,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      resident_id TEXT NOT NULL,
      resident_name TEXT NOT NULL,
      resident_email TEXT DEFAULT '',
      resident_phone TEXT DEFAULT '',
      locality TEXT NOT NULL,
      reported_at TEXT NOT NULL,
      assigned_technician_id TEXT,
      assigned_technician_name TEXT DEFAULT '',
      escalation_deadline TEXT NOT NULL,
      escalated_at TEXT NOT NULL,
      escalation_reason TEXT NOT NULL,
      previous_priority TEXT NOT NULL,
      escalated_priority TEXT NOT NULL,
      assigned_authority_id TEXT,
      assigned_authority_name TEXT DEFAULT '',
      authority_remarks TEXT DEFAULT '',
      resolution_timestamp TEXT,
      current_status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(complaint_id, cycle_number)
    );

    CREATE TABLE IF NOT EXISTS escalation_actions (
      id TEXT PRIMARY KEY,
      escalation_history_id TEXT NOT NULL REFERENCES escalation_history(id) ON DELETE CASCADE,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action_type TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  migrateUsersRoleConstraintIfNeeded();

  // Safe idempotent column migrations for existing complaints tables
  ensureColumn('complaints', 'escalation_deadline', 'TEXT');
  ensureColumn('complaints', 'escalation_status', "TEXT NOT NULL DEFAULT 'within_sla'");
  ensureColumn('complaints', 'escalated_at', 'TEXT');
  ensureColumn('complaints', 'escalation_reason', "TEXT DEFAULT ''");
  ensureColumn('complaints', 'assigned_authority', 'TEXT REFERENCES users(id)');
  ensureColumn('complaints', 'authority_remarks', "TEXT DEFAULT ''");
  ensureColumn('complaints', 'resolution_timestamp', 'TEXT');
  ensureColumn('complaints', 'approaching_notified_at', 'TEXT');
  ensureColumn('complaints', 'escalation_notified_at', 'TEXT');
  ensureColumn('complaints', 'escalated_priority_before', 'TEXT');
  ensureColumn('complaints', 'sla_cycle', 'INTEGER NOT NULL DEFAULT 1');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_complaints_resident ON complaints(resident_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_technician ON complaints(assigned_technician_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_locality ON complaints(locality);
    CREATE INDEX IF NOT EXISTS idx_complaints_reported_at ON complaints(reported_at);
    CREATE INDEX IF NOT EXISTS idx_complaints_escalation ON complaints(escalation_status, escalation_deadline);
    CREATE INDEX IF NOT EXISTS idx_assignments_tech ON assignments(technician_id);
    CREATE INDEX IF NOT EXISTS idx_status_history_complaint ON status_history(complaint_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_repair_evidence_complaint ON repair_evidence(complaint_id, category);
    CREATE INDEX IF NOT EXISTS idx_repair_evidence_tech ON repair_evidence(technician_id);
    CREATE INDEX IF NOT EXISTS idx_escalation_history_complaint ON escalation_history(complaint_id);
    CREATE INDEX IF NOT EXISTS idx_escalation_history_escalated_at ON escalation_history(escalated_at);
    CREATE INDEX IF NOT EXISTS idx_escalation_actions_complaint ON escalation_actions(complaint_id, created_at);
  `);

  backfillComplaintSlaColumns();

  const defaultSettings: Array<[string, string]> = [
    ['cluster_radius_meters', '1200'],
    ['cluster_time_window_hours', '12'],
    ['cluster_min_points', '2'],
    ['weather_high_rain_mm', '10'],
    ['weather_moderate_rain_mm', '2.5'],
    ['weather_high_wind_kmh', '45'],
    ['weather_moderate_wind_kmh', '25'],
    ['default_map_center_lat', '12.9716'],
    ['default_map_center_lng', '77.5946'],
    ['admin_claim_hash', ''],
    ['evidence_max_image_mb', '5'],
    ['evidence_max_images_per_complaint', '5'],
    ['evidence_max_video_mb', '25'],
    ['evidence_max_videos_per_complaint', '2'],
  ];

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO system_settings (key, value, updated_at)
    VALUES (?, ?, ?)
  `);
  const now = new Date().toISOString();
  for (const [key, value] of defaultSettings) {
    insertSetting.run(key, value, now);
  }
}

export function getSetting(key: string, fallback = ''): string {
  const row = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, new Date().toISOString());
}
