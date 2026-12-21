/**
 * Sakala-style SLA enforcement.
 *
 *  1. Auto-escalation chain: when a file misses its SLA it is reassigned to the
 *     next officer up (the officer's supervisor), then to the department head.
 *     Each higher level gets half the original SLA (minimum 24h) to act.
 *  2. Delay compensation: the citizen is owed a fixed amount per day of delay
 *     (default Rs 20/day, capped at Rs 500, as under the Karnataka Sakala Act) and
 *     the same amount is recorded as a penalty against the officer who held the
 *     file when the SLA was missed.
 * Every step is written to the immutable ledger.
 */
const { getDb } = require('../db/schema');
const { writeBlock } = require('./ledger');
const { notify } = require('./notify');

const OPEN = ['submitted', 'under_review', 'escalated'];

function systemUserId(db) {
  return db.prepare("SELECT id FROM users WHERE email='system@prajakeeya.gov'").get()?.id;
}

/** Officer currently standing in for `officerId` (delegation log), or the officer themself. */
function activeSubstitute(db, officerId) {
  if (!officerId) return null;
  const today = new Date().toISOString().slice(0, 10);
  const d = db.prepare(`SELECT substitute_id FROM delegations
    WHERE officer_id=? AND revoked_at IS NULL AND start_date<=? AND end_date>=?
    ORDER BY id DESC LIMIT 1`).get(officerId, today, today);
  return d ? d.substitute_id : officerId;
}

function nextOfficerUp(db, file) {
  const current = file.officer_id ? db.prepare('SELECT * FROM users WHERE id=?').get(file.officer_id) : null;
  if (current && current.supervisor_id && current.supervisor_id !== current.id) {
    return db.prepare('SELECT * FROM users WHERE id=?').get(current.supervisor_id);
  }
  const head = db.prepare("SELECT * FROM users WHERE role='officer' AND is_dept_head=1 AND dept_id=? AND is_active=1")
    .get(file.dept_id);
  if (head && (!current || head.id !== current.id)) return head;
  return null; // top of the chain
}

function hoursSince(ts) {
  return (Date.now() - new Date(ts).getTime()) / 3600000;
}

function serviceFor(db, file) {
  if (file.service_id) {
    const s = db.prepare('SELECT * FROM services WHERE id=?').get(file.service_id);
    if (s) return s;
  }
  return { compensation_per_day: 20, max_compensation: 500 };
}

function escalateFiles() {
  const db = getDb();
  const sys = systemUserId(db);
  const files = db.prepare(`SELECT * FROM files WHERE status IN (${OPEN.map(() => '?').join(',')})`).all(...OPEN);
  const escalated = [];

  for (const f of files) {
    const level = f.escalation_level || 0;
    const window = level === 0 ? f.sla_hours : Math.max(24, Math.round(f.sla_hours / 2));
    const since = level === 0 ? f.created_at : (f.escalated_at || f.updated_at);
    if (hoursSince(since) <= window) continue;

    const next = nextOfficerUp(db, f);
    const now = new Date().toISOString();

    if (!next) {
      // Top of the chain — raise a critical alert once
      const exists = db.prepare(`SELECT id FROM alerts WHERE type='sla_chain_exhausted' AND entity_type='file' AND entity_id=? AND resolved=0`).get(f.id);
      if (!exists) {
        db.prepare(`INSERT INTO alerts (type,severity,message,entity_type,entity_id) VALUES (?,?,?,?,?)`)
          .run('sla_chain_exhausted', 'critical',
            `File #${f.id} "${f.title}" breached SLA at every level including the department head`, 'file', f.id);
      }
      continue;
    }

    const assignee = activeSubstitute(db, next.id);
    db.prepare(`UPDATE files SET status='escalated', officer_id=?, escalation_level=?, escalated_at=?, updated_at=?,
                original_officer_id=COALESCE(original_officer_id, officer_id) WHERE id=?`)
      .run(assignee, level + 1, now, now, f.id);

    const note = `Auto-escalated: SLA of ${window}h missed at level ${level}. Reassigned to ${next.name}` +
      (assignee !== next.id ? ' (via delegation to substitute)' : '') + '.';
    if (sys) {
      db.prepare(`INSERT INTO file_actions (file_id, actor_id, action, note, from_status, to_status) VALUES (?,?,?,?,?,?)`)
        .run(f.id, sys, 'auto_escalate', note, f.status, 'escalated');
    }
    writeBlock({
      actor_id: null, actor_email: 'system', action_type: 'FILE_AUTO_ESCALATE', entity_type: 'file', entity_id: f.id,
      payload: { from_officer: f.officer_id, to_officer: assignee, level: level + 1, sla_hours: window },
    });
    notify(f.citizen_id,
      `Your application #${f.id} was not handled in time and has been escalated to ${next.name}.`,
      `ನಿಮ್ಮ ಅರ್ಜಿ #${f.id} ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ವಿಲೇವಾರಿಯಾಗದ ಕಾರಣ ${next.name} ಅವರಿಗೆ ಮೇಲ್ದರ್ಜೆಗೇರಿಸಲಾಗಿದೆ.`);
    escalated.push({ file_id: f.id, to: assignee, level: level + 1 });
  }
  return escalated;
}

/** Recalculate compensation for every file that missed its SLA (open or closed late). */
function accrueCompensation() {
  const db = getDb();
  const files = db.prepare(`
    SELECT f.* FROM files f
    WHERE (julianday(COALESCE(
             CASE WHEN f.status IN ('approved','rejected','closed') THEN COALESCE(f.closed_at, f.updated_at) END,
             'now')) - julianday(f.created_at)) * 24 > f.sla_hours
  `).all();

  const upsert = db.prepare(`
    INSERT INTO delay_compensation (file_id, citizen_id, officer_id, days_late, citizen_amount, officer_penalty, status, updated_at)
    VALUES (@file_id, @citizen_id, @officer_id, @days_late, @amount, @amount, @status, CURRENT_TIMESTAMP)
    ON CONFLICT(file_id) DO UPDATE SET days_late=@days_late, citizen_amount=@amount, officer_penalty=@amount,
      status=CASE WHEN delay_compensation.status='paid' THEN 'paid' ELSE @status END, updated_at=CURRENT_TIMESTAMP
  `);

  let changed = 0;
  for (const f of files) {
    const closed = ['approved', 'rejected', 'closed'].includes(f.status);
    const end = closed ? new Date(f.closed_at || f.updated_at) : new Date();
    const hoursLate = (end - new Date(f.created_at)) / 3600000 - f.sla_hours;
    const daysLate = Math.max(1, Math.ceil(hoursLate / 24));
    const svc = serviceFor(db, f);
    const amount = Math.min(svc.max_compensation, daysLate * svc.compensation_per_day);
    const prev = db.prepare('SELECT days_late, status FROM delay_compensation WHERE file_id=?').get(f.id);
    const status = closed ? 'payable' : 'accruing';
    if (prev && prev.days_late === daysLate && (prev.status === status || prev.status === 'paid')) continue;
    // Penalty goes to the officer who held the file when the SLA was first missed
    const responsible = f.original_officer_id || f.officer_id;
    upsert.run({ file_id: f.id, citizen_id: f.citizen_id, officer_id: responsible, days_late: daysLate, amount, status });
    if (!prev) {
      writeBlock({
        actor_id: null, actor_email: 'system', action_type: 'DELAY_COMPENSATION', entity_type: 'file', entity_id: f.id,
        payload: { officer_id: responsible, per_day: svc.compensation_per_day, cap: svc.max_compensation },
      });
    }
    changed++;
  }
  return changed;
}

function runSla() {
  const escalated = escalateFiles();
  const compensation = accrueCompensation();
  return { escalated, compensation_updated: compensation };
}

module.exports = { runSla, escalateFiles, accrueCompensation, activeSubstitute };
