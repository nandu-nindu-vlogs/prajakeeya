const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'prajakeeya.db');
let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF'); // off during migration
    initSchema();
    runMigrations();
    initV3Schema();
    db.pragma('foreign_keys = ON');
  }
  return db;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, name_kn TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, name_kn TEXT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('citizen','officer','admin','auditor','contractor','representative')),
      aadhaar_id TEXT UNIQUE,
      dept_id INTEGER REFERENCES departments(id),
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS contractor_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      company_name TEXT NOT NULL,
      contractor_type TEXT NOT NULL,
      license_no TEXT, gst_no TEXT, pan_no TEXT,
      experience_years INTEGER DEFAULT 0,
      turnover_cr REAL DEFAULT 0,
      address TEXT, specialization TEXT,
      verified INTEGER DEFAULT 0,
      verified_by INTEGER REFERENCES users(id),
      verified_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL, description TEXT, category TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','under_review','approved','rejected','escalated','closed')),
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      officer_id INTEGER REFERENCES users(id),
      dept_id INTEGER REFERENCES departments(id),
      sla_hours INTEGER DEFAULT 48,
      priority TEXT DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
      document_path TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS file_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER NOT NULL REFERENCES files(id),
      actor_id INTEGER NOT NULL REFERENCES users(id),
      action TEXT NOT NULL, note TEXT,
      from_status TEXT, to_status TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS beneficiaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, aadhaar_id TEXT NOT NULL,
      scheme TEXT NOT NULL, amount REAL NOT NULL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','verified','approved','rejected','duplicate')),
      verified_by INTEGER REFERENCES users(id),
      bank_account TEXT, transfer_ref TEXT, notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tenders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL, description TEXT,
      dept_id INTEGER REFERENCES departments(id),
      budget REAL NOT NULL, deadline DATETIME NOT NULL,
      status TEXT DEFAULT 'open' CHECK(status IN ('open','closed','awarded','cancelled')),
      criteria_json TEXT DEFAULT '[]',
      winner_bid_id INTEGER,
      category TEXT DEFAULT 'General',
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER NOT NULL REFERENCES tenders(id),
      contractor_id INTEGER REFERENCES users(id),
      vendor_name TEXT NOT NULL, vendor_email TEXT NOT NULL,
      amount REAL NOT NULL, technical_score REAL DEFAULT 0,
      proposal TEXT, score REAL,
      conflict_flag INTEGER DEFAULT 0,
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      revealed INTEGER DEFAULT 0, is_winner INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER REFERENCES tenders(id),
      vendor_name TEXT NOT NULL, amount REAL NOT NULL, description TEXT,
      status TEXT DEFAULT 'created' CHECK(status IN ('created','gr_submitted','invoice_submitted','matched','paid','blocked')),
      match_status TEXT, mismatch_reason TEXT, paid_at DATETIME,
      dept_id INTEGER REFERENCES departments(id),
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS goods_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
      received_by INTEGER REFERENCES users(id),
      quantity_received INTEGER, notes TEXT,
      received_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
      invoice_number TEXT NOT NULL, amount REAL NOT NULL,
      status TEXT DEFAULT 'submitted' CHECK(status IN ('submitted','matched','rejected','paid')),
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL, description TEXT,
      dept_id INTEGER REFERENCES departments(id),
      tender_id INTEGER REFERENCES tenders(id),
      po_id INTEGER REFERENCES purchase_orders(id),
      contractor_id INTEGER REFERENCES users(id),
      contractor_name TEXT,
      budget REAL, actual_cost REAL DEFAULT 0,
      start_date DATE, expected_end_date DATE, actual_end_date DATE,
      status TEXT DEFAULT 'planning' CHECK(status IN ('planning','ongoing','completed','delayed','suspended','cancelled')),
      completion_pct INTEGER DEFAULT 0,
      location TEXT, category TEXT,
      is_public INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS project_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      actor_id INTEGER REFERENCES users(id),
      actor_name TEXT, actor_role TEXT,
      update_type TEXT NOT NULL CHECK(update_type IN ('milestone','progress','delay','issue','completion','photo')),
      description TEXT NOT NULL,
      completion_pct INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS project_objections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      citizen_id INTEGER REFERENCES users(id),
      citizen_name TEXT,
      subject TEXT NOT NULL, description TEXT NOT NULL,
      category TEXT DEFAULT 'query' CHECK(category IN ('query','objection','complaint','suggestion')),
      status TEXT DEFAULT 'open' CHECK(status IN ('open','answered','closed')),
      response TEXT, responded_by INTEGER REFERENCES users(id),
      responded_at DATETIME,
      is_public INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      block_hash TEXT NOT NULL UNIQUE, prev_hash TEXT NOT NULL,
      actor_id INTEGER, actor_email TEXT,
      action_type TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id INTEGER,
      payload_json TEXT NOT NULL, timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('low','medium','high','critical')),
      message TEXT NOT NULL, entity_type TEXT, entity_id INTEGER,
      resolved INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS budget_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dept_id INTEGER REFERENCES departments(id),
      fiscal_year INTEGER NOT NULL, allocated REAL NOT NULL, spent REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS grievances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id TEXT UNIQUE NOT NULL,
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      dept_id INTEGER REFERENCES departments(id),
      subject TEXT NOT NULL, description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'service' CHECK(category IN ('delay','corruption','service','other')),
      status TEXT DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved','escalated','closed')),
      priority TEXT DEFAULT 'medium' CHECK(priority IN ('low','medium','high','critical')),
      assigned_to INTEGER REFERENCES users(id),
      sla_hours INTEGER DEFAULT 72, resolution_note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS grievance_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grievance_id INTEGER NOT NULL REFERENCES grievances(id),
      actor_id INTEGER NOT NULL REFERENCES users(id),
      actor_name TEXT, actor_role TEXT, action TEXT NOT NULL, note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS generated_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      doc_type TEXT NOT NULL CHECK(doc_type IN ('income','caste','domicile','scheme_eligibility')),
      cert_number TEXT UNIQUE NOT NULL, citizen_name TEXT NOT NULL, citizen_aadhaar TEXT,
      data_json TEXT NOT NULL,
      status TEXT DEFAULT 'active' CHECK(status IN ('active','revoked')),
      issued_at DATETIME DEFAULT CURRENT_TIMESTAMP, valid_until DATETIME
    );
  `);
}

function rebuildTablesWithLegacyUserReference() {
  const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND sql IS NOT NULL AND sql LIKE '%users_old%'").all();
  if (!tables.length) return;

  console.log('[MIGRATE] Rebuilding tables that still reference legacy users_old table...');
  const originalForeignKeys = db.pragma('foreign_keys');
  db.pragma('foreign_keys = OFF');

  try {
    for (const { name, sql } of tables) {
      const tempName = `${name}_new`;
      const rebuiltSql = sql.replace(/CREATE TABLE\s+"?\w+"?\s*\(/i, `CREATE TABLE ${tempName} (`).replace(/users_old/g, 'users');
      db.exec(rebuiltSql);
      db.exec(`INSERT INTO ${tempName} SELECT * FROM ${name}`);
      db.exec(`DROP TABLE ${name}`);
      db.exec(`ALTER TABLE ${tempName} RENAME TO ${name}`);
      console.log(`[MIGRATE] Rebuilt ${name}`);
    }
  } finally {
    db.pragma(`foreign_keys = ${originalForeignKeys}`);
  }
}

function runMigrations() {
  rebuildTablesWithLegacyUserReference();

  // Migration: rebuild users table if it doesn't support 'contractor' role
  // (old DB has a CHECK constraint that excludes contractor)
  try {
    const info = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
    if (!info) {
      const legacy = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users_old'").get();
      if (legacy) {
        console.log('[MIGRATE] Restoring users table from users_old...');
        db.exec('ALTER TABLE users_old RENAME TO users');
      }
    } else if (!info.sql.includes("'contractor'")) {
      console.log('[MIGRATE] Upgrading users table to support contractor role...');
      db.exec(`
        DROP TABLE IF EXISTS users_new;
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL, name_kn TEXT,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('citizen','officer','admin','auditor','contractor')),
          aadhaar_id TEXT UNIQUE,
          dept_id INTEGER REFERENCES departments(id),
          is_active INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO users_new (id, name, name_kn, email, password_hash, role, aadhaar_id, dept_id, is_active, created_at)
        SELECT id, name, name_kn, email, password_hash, role, aadhaar_id, dept_id, is_active, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      console.log('[MIGRATE] users table upgraded.');
    }
  } catch(e) {
    console.error('[MIGRATE] users migration error:', e.message);
  }

  // Remove stale backup table if present from a previous failed migration.
  try {
    const legacy = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users_old'").get();
    if (legacy) {
      db.exec('DROP TABLE users_old');
    }
  } catch(_) {}

  // Migration: ensure new tables exist (for existing DBs)
  // contractor_profiles, projects, project_updates, project_objections
  // These use CREATE TABLE IF NOT EXISTS so they're safe to re-run — already done in initSchema
  // Just verify alerts table has the right columns
  try {
    db.prepare('SELECT resolved FROM alerts LIMIT 1').get();
  } catch(e) {
    // alerts table missing resolved column — old schema
    try { db.exec('ALTER TABLE alerts ADD COLUMN resolved INTEGER DEFAULT 0'); } catch(_) {}
  }

  // ── v3 columns (accountability / responsibility / transparency suite) ──────
  const addCol = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  };
  // Columns older databases may lack
  addCol('bids', 'contractor_id', 'INTEGER');
  addCol('bids', 'technical_score', 'REAL DEFAULT 0');
  addCol('bids', 'is_winner', 'INTEGER DEFAULT 0');
  addCol('tenders', 'category', "TEXT DEFAULT 'General'");
  addCol('purchase_orders', 'match_status', 'TEXT');
  addCol('purchase_orders', 'mismatch_reason', 'TEXT');
  addCol('purchase_orders', 'paid_at', 'DATETIME');
  addCol('users', 'supervisor_id', 'INTEGER');
  addCol('users', 'is_dept_head', 'INTEGER DEFAULT 0');
  addCol('users', 'ward', 'TEXT');
  addCol('files', 'service_id', 'INTEGER');
  addCol('files', 'escalation_level', 'INTEGER DEFAULT 0');
  addCol('files', 'escalated_at', 'DATETIME');
  addCol('files', 'original_officer_id', 'INTEGER');
  addCol('files', 'rejection_code', 'TEXT');
  addCol('files', 'closed_at', 'DATETIME');
  addCol('bids', 'sealed_payload', 'TEXT');
  addCol('bids', 'sealed', 'INTEGER DEFAULT 0');
  addCol('bids', 'opened_at', 'DATETIME');
  addCol('ledger', 'signature', 'TEXT');
  addCol('projects', 'ward', 'TEXT');
  addCol('projects', 'lat', 'REAL');
  addCol('projects', 'lng', 'REAL');
  addCol('projects', 'source', 'TEXT');
  addCol('project_updates', 'upload_id', 'INTEGER');
  addCol('project_updates', 'milestone_id', 'INTEGER');
  addCol('project_objections', 'upheld', 'INTEGER DEFAULT 0');
  addCol('purchase_orders', 'project_id', 'INTEGER');
  addCol('purchase_orders', 'milestone_id', 'INTEGER');
  addCol('goods_receipts', 'upload_id', 'INTEGER');
  addCol('beneficiaries', 'ward', 'TEXT');
  addCol('tenders', 'awarded_at', 'DATETIME');

  // ── v4: MLA / MP constituencies and representative call booking ────────────
  addCol('users', 'mla_ac_id', 'INTEGER');   // assembly constituency (MLA)
  addCol('users', 'mp_pc_id', 'INTEGER');    // parliamentary constituency (MP)
  addCol('users', 'phone', 'TEXT');

  // Allow the 'representative' role on databases created before it existed.
  // Rebuild users from its own stored definition so every later column is kept.
  try {
    const info = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
    if (info && !info.sql.includes("'representative'")) {
      console.log('[MIGRATE] Adding representative role to users...');
      const newSql = info.sql
        .replace(/CREATE TABLE\s+"?users"?\s*\(/i, 'CREATE TABLE users_v4 (')
        .replace("'contractor'))", "'contractor','representative'))");
      db.exec('DROP TABLE IF EXISTS users_v4');
      db.exec(newSql);
      db.exec('INSERT INTO users_v4 SELECT * FROM users');
      db.exec('DROP TABLE users');
      db.exec('ALTER TABLE users_v4 RENAME TO users');
    }
  } catch (e) {
    console.error('[MIGRATE] representative role migration error:', e.message);
  }
}

function initV3Schema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER REFERENCES users(id),
      entity_type TEXT, entity_id INTEGER,
      filename TEXT NOT NULL, original_name TEXT, mime TEXT, size INTEGER,
      sha256 TEXT NOT NULL,
      lat REAL, lng REAL, captured_at TEXT, gps_source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS rejection_reasons (
      code TEXT PRIMARY KEY,
      title TEXT NOT NULL, title_kn TEXT NOT NULL,
      rule_ref TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL, name_kn TEXT NOT NULL,
      category TEXT NOT NULL,
      dept_id INTEGER REFERENCES departments(id),
      sla_hours INTEGER NOT NULL,
      fee REAL DEFAULT 0,
      documents_json TEXT DEFAULT '[]',
      documents_kn_json TEXT DEFAULT '[]',
      owner_role TEXT NOT NULL, owner_role_kn TEXT,
      compensation_per_day REAL DEFAULT 20,
      max_compensation REAL DEFAULT 500,
      description TEXT, description_kn TEXT
    );

    CREATE TABLE IF NOT EXISTS delay_compensation (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER UNIQUE NOT NULL REFERENCES files(id),
      citizen_id INTEGER REFERENCES users(id),
      officer_id INTEGER REFERENCES users(id),
      days_late INTEGER DEFAULT 0,
      citizen_amount REAL DEFAULT 0,
      officer_penalty REAL DEFAULT 0,
      status TEXT DEFAULT 'accruing' CHECK(status IN ('accruing','payable','paid')),
      paid_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS appeals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER NOT NULL REFERENCES files(id),
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      original_officer_id INTEGER REFERENCES users(id),
      appellate_officer_id INTEGER REFERENCES users(id),
      grounds TEXT NOT NULL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','upheld','overturned')),
      decision_note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      decided_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS officer_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER NOT NULL REFERENCES files(id),
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      officer_id INTEGER NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(file_id, citizen_id)
    );

    CREATE TABLE IF NOT EXISTS whistleblower_tips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_hash TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      dept_id INTEGER,
      sealed_payload TEXT NOT NULL,
      status TEXT DEFAULT 'received' CHECK(status IN ('received','under_investigation','action_taken','closed')),
      public_note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS delegations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      officer_id INTEGER NOT NULL REFERENCES users(id),
      substitute_id INTEGER NOT NULL REFERENCES users(id),
      start_date DATE NOT NULL, end_date DATE NOT NULL,
      reason TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id),
      revoked_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS project_milestones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      seq INTEGER NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      due_date DATE,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','proof_submitted','verified','rejected','paid')),
      proof_upload_id INTEGER REFERENCES uploads(id),
      proof_note TEXT,
      verified_by INTEGER REFERENCES users(id),
      verified_at DATETIME,
      inspection_note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS contractor_debarments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contractor_id INTEGER NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      automatic INTEGER DEFAULT 0,
      start_date DATE NOT NULL, end_date DATE,
      lifted_at DATETIME, lifted_by INTEGER,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS beneficial_owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contractor_id INTEGER NOT NULL REFERENCES users(id),
      owner_name TEXT NOT NULL,
      id_number TEXT,
      share_pct REAL DEFAULT 0,
      relation TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS social_audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ward TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT DEFAULT 'open' CHECK(status IN ('open','closed')),
      closes_on DATE,
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS social_audit_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      audit_id INTEGER NOT NULL REFERENCES social_audits(id),
      item_type TEXT NOT NULL CHECK(item_type IN ('work','payment','beneficiary')),
      ref_id INTEGER,
      label TEXT NOT NULL,
      amount REAL
    );

    CREATE TABLE IF NOT EXISTS social_audit_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES social_audit_items(id),
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      verdict TEXT NOT NULL CHECK(verdict IN ('confirm','dispute')),
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(item_id, citizen_id)
    );

    CREATE TABLE IF NOT EXISTS pb_cycles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ward TEXT NOT NULL,
      title TEXT NOT NULL,
      total_amount REAL NOT NULL,
      votes_per_citizen INTEGER DEFAULT 3,
      status TEXT DEFAULT 'proposals' CHECK(status IN ('proposals','voting','closed')),
      dept_id INTEGER REFERENCES departments(id),
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      closed_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS pb_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cycle_id INTEGER NOT NULL REFERENCES pb_cycles(id),
      citizen_id INTEGER REFERENCES users(id),
      title TEXT NOT NULL, description TEXT,
      cost REAL NOT NULL,
      status TEXT DEFAULT 'submitted' CHECK(status IN ('submitted','selected','not_selected')),
      project_id INTEGER REFERENCES projects(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS pb_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      proposal_id INTEGER NOT NULL REFERENCES pb_proposals(id),
      cycle_id INTEGER NOT NULL REFERENCES pb_cycles(id),
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(proposal_id, citizen_id)
    );

    CREATE TABLE IF NOT EXISTS representatives (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, name_kn TEXT,
      office TEXT NOT NULL,
      constituency TEXT NOT NULL, constituency_kn TEXT,
      party TEXT,
      term_start DATE, term_end DATE
    );

    CREATE TABLE IF NOT EXISTS promises (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rep_id INTEGER NOT NULL REFERENCES representatives(id),
      text TEXT NOT NULL, text_kn TEXT,
      category TEXT,
      made_on DATE,
      target_date DATE,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS promise_projects (
      promise_id INTEGER NOT NULL REFERENCES promises(id),
      project_id INTEGER NOT NULL REFERENCES projects(id),
      PRIMARY KEY (promise_id, project_id)
    );

    CREATE TABLE IF NOT EXISTS rep_funds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rep_id INTEGER NOT NULL REFERENCES representatives(id),
      fund TEXT NOT NULL,
      fiscal_year INTEGER NOT NULL,
      project_id INTEGER REFERENCES projects(id),
      purpose TEXT,
      sanctioned REAL NOT NULL DEFAULT 0,
      released REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ledger_anchors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      anchor_date TEXT NOT NULL,
      block_id INTEGER NOT NULL,
      head_hash TEXT NOT NULL,
      block_count INTEGER NOT NULL,
      signature TEXT NOT NULL,
      published_to TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Assembly (AC, MLA) and parliamentary (PC, MP) constituencies; an AC sits inside one PC
    CREATE TABLE IF NOT EXISTS constituencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('AC','PC')),
      name TEXT NOT NULL, name_kn TEXT,
      parent_id INTEGER REFERENCES constituencies(id),
      UNIQUE(type, name)
    );

    CREATE TABLE IF NOT EXISTS constituency_wards (
      ac_id INTEGER NOT NULL REFERENCES constituencies(id),
      ward TEXT NOT NULL UNIQUE
    );

    -- Weekly hours when a representative takes citizen calls
    CREATE TABLE IF NOT EXISTS rep_availability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rep_id INTEGER NOT NULL REFERENCES representatives(id),
      weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      slot_minutes INTEGER DEFAULT 20
    );

    -- Public calendar entries (assembly sessions, visits, meetings); blocks_calls closes the day for calls
    CREATE TABLE IF NOT EXISTS rep_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rep_id INTEGER NOT NULL REFERENCES representatives(id),
      date DATE NOT NULL,
      start_time TEXT, end_time TEXT,
      title TEXT NOT NULL, title_kn TEXT,
      kind TEXT DEFAULT 'meeting',
      location TEXT,
      blocks_calls INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS rep_calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rep_id INTEGER NOT NULL REFERENCES representatives(id),
      citizen_id INTEGER NOT NULL REFERENCES users(id),
      date DATE NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      mode TEXT DEFAULT 'phone' CHECK(mode IN ('phone','video')),
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      phone TEXT,
      status TEXT DEFAULT 'requested' CHECK(status IN ('requested','confirmed','declined','completed','cancelled')),
      call_link TEXT,
      rep_note TEXT,
      outcome TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      channel TEXT NOT NULL DEFAULT 'sms',
      message TEXT NOT NULL, message_kn TEXT,
      status TEXT DEFAULT 'queued',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  for (const col of ['constituency_id', 'user_id']) {
    const cols = db.prepare('PRAGMA table_info(representatives)').all().map(c => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE representatives ADD COLUMN ${col} INTEGER`);
  }
}

module.exports = { getDb };
