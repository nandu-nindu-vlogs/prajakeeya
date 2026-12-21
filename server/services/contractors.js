/**
 * Contractor performance score and debarment (blacklist).
 *
 * Score starts at 100:
 *   -10 per project delayed or past its end date and not complete
 *   -15 per milestone that failed inspection
 *    -5 per citizen objection upheld against one of their projects
 *    -5 per invoice that failed the 3-way match
 *    +5 per project completed on time (score capped at 100)
 * A contractor whose score falls below DEBAR_THRESHOLD is barred from bidding
 * for a year automatically. Admins can also debar or lift a debarment by hand.
 */
const { getDb } = require('../db/schema');
const { writeBlock } = require('./ledger');

const DEBAR_THRESHOLD = 50;

function scoreContractor(contractorId) {
  const db = getDb();
  const profile = db.prepare('SELECT company_name FROM contractor_profiles WHERE user_id=?').get(contractorId);
  const today = new Date().toISOString().slice(0, 10);

  const delayed = db.prepare(`SELECT COUNT(*) c FROM projects WHERE contractor_id=?
    AND (status='delayed' OR (expected_end_date < ? AND status NOT IN ('completed','cancelled')))`).get(contractorId, today).c;
  const failedInspections = db.prepare(`SELECT COUNT(*) c FROM project_milestones m JOIN projects p ON p.id=m.project_id
    WHERE p.contractor_id=? AND m.status='rejected'`).get(contractorId).c;
  const upheld = db.prepare(`SELECT COUNT(*) c FROM project_objections o JOIN projects p ON p.id=o.project_id
    WHERE p.contractor_id=? AND o.upheld=1`).get(contractorId).c;
  const mismatches = profile ? db.prepare(`SELECT COUNT(*) c FROM purchase_orders WHERE vendor_name=? AND match_status='mismatch'`)
    .get(profile.company_name).c : 0;
  const onTime = db.prepare(`SELECT COUNT(*) c FROM projects WHERE contractor_id=? AND status='completed'
    AND (actual_end_date IS NULL OR actual_end_date <= expected_end_date)`).get(contractorId).c;

  const breakdown = [
    { key: 'delayed_projects', count: delayed, points: -10 * delayed },
    { key: 'failed_inspections', count: failedInspections, points: -15 * failedInspections },
    { key: 'upheld_objections', count: upheld, points: -5 * upheld },
    { key: 'invoice_mismatches', count: mismatches, points: -5 * mismatches },
    { key: 'on_time_completions', count: onTime, points: 5 * onTime },
  ];
  const score = Math.max(0, Math.min(100, 100 + breakdown.reduce((s, b) => s + b.points, 0)));
  return { score, breakdown, threshold: DEBAR_THRESHOLD };
}

function activeDebarment(contractorId) {
  const today = new Date().toISOString().slice(0, 10);
  return getDb().prepare(`SELECT * FROM contractor_debarments WHERE contractor_id=? AND lifted_at IS NULL
    AND start_date<=? AND (end_date IS NULL OR end_date>=?) ORDER BY id DESC LIMIT 1`).get(contractorId, today, today);
}

/** Recompute every contractor; auto-debar anyone under the threshold. */
function enforceDebarments() {
  const db = getDb();
  const contractors = db.prepare("SELECT id, name, email FROM users WHERE role='contractor'").all();
  const debarred = [];
  for (const c of contractors) {
    const { score } = scoreContractor(c.id);
    if (score < DEBAR_THRESHOLD && !activeDebarment(c.id)) {
      const start = new Date().toISOString().slice(0, 10);
      const end = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      db.prepare(`INSERT INTO contractor_debarments (contractor_id, reason, automatic, start_date, end_date) VALUES (?,?,1,?,?)`)
        .run(c.id, `Performance score ${score} fell below ${DEBAR_THRESHOLD}`, start, end);
      db.prepare(`INSERT INTO alerts (type,severity,message,entity_type,entity_id) VALUES (?,?,?,?,?)`)
        .run('contractor_debarred', 'high', `${c.name} automatically barred from bidding (score ${score})`, 'user', c.id);
      writeBlock({ actor_id: null, actor_email: 'system', action_type: 'CONTRACTOR_DEBARRED', entity_type: 'user', entity_id: c.id,
        payload: { score, automatic: true, until: end } });
      debarred.push(c.id);
    }
  }
  return debarred;
}

module.exports = { scoreContractor, activeDebarment, enforceDebarments, DEBAR_THRESHOLD };
