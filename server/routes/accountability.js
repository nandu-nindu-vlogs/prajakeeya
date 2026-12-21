/**
 * Accountability & responsibility features:
 *   - Citizen charter (services with documents, fee, SLA, owner)
 *   - Officer and department public scorecards
 *   - Delegation log (leave hand-overs)
 *   - Whistleblower channel (anonymous, encrypted, auditor-only)
 *   - Notifications outbox
 *   - Manual SLA run (escalation + compensation)
 */
const express = require('express');
const crypto = require('crypto');
const wrap = require('../middleware/wrap');
const { getDb } = require('../db/schema');
const { authenticate, authorize } = require('../middleware/auth');
const { writeBlock } = require('../services/ledger');
const { seal, unseal } = require('../services/secrets');
const { runSla } = require('../services/escalation');

const router = express.Router();

// ── Citizen charter ──────────────────────────────────────────────────────────
const parseSvc = s => ({
  ...s,
  documents: JSON.parse(s.documents_json || '[]'),
  documents_kn: JSON.parse(s.documents_kn_json || '[]'),
});

router.get('/services', wrap((req, res) => {
  const rows = getDb().prepare(`SELECT s.*, d.name AS dept_name, d.name_kn AS dept_name_kn
    FROM services s LEFT JOIN departments d ON d.id=s.dept_id ORDER BY d.id, s.name`).all();
  res.json(rows.map(parseSvc));
}));

router.get('/services/:id', wrap((req, res) => {
  const s = getDb().prepare(`SELECT s.*, d.name AS dept_name, d.name_kn AS dept_name_kn
    FROM services s LEFT JOIN departments d ON d.id=s.dept_id WHERE s.id=?`).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Not found' });
  res.json(parseSvc(s));
}));

// ── Public scorecards ────────────────────────────────────────────────────────
function officerScorecards(db) {
  const officers = db.prepare(`SELECT u.id, u.name, u.dept_id, u.is_dept_head, d.name AS dept_name, d.name_kn AS dept_name_kn
    FROM users u LEFT JOIN departments d ON d.id=u.dept_id WHERE u.role='officer' AND u.is_active=1`).all();

  return officers.map(o => {
    const decided = db.prepare(`SELECT
        COUNT(*) total,
        SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) rejected,
        SUM(CASE WHEN (julianday(COALESCE(closed_at, updated_at)) - julianday(created_at))*24 <= sla_hours THEN 1 ELSE 0 END) on_time,
        AVG((julianday(COALESCE(closed_at, updated_at)) - julianday(created_at))*24) avg_hours
      FROM files WHERE COALESCE(original_officer_id, officer_id)=? AND status IN ('approved','rejected','closed')`).get(o.id);
    const pending = db.prepare(`SELECT COUNT(*) c, SUM(CASE WHEN (julianday('now')-julianday(created_at))*24 > sla_hours THEN 1 ELSE 0 END) overdue
      FROM files WHERE officer_id=? AND status IN ('submitted','under_review','escalated')`).get(o.id);
    const escalatedAway = db.prepare(`SELECT COUNT(*) c FROM files WHERE original_officer_id=? AND escalation_level>0`).get(o.id).c;
    const appeals = db.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN status='overturned' THEN 1 ELSE 0 END) overturned
      FROM appeals WHERE original_officer_id=?`).get(o.id);
    const rating = db.prepare('SELECT AVG(rating) avg, COUNT(*) n FROM officer_ratings WHERE officer_id=?').get(o.id);
    const penalty = db.prepare('SELECT COALESCE(SUM(officer_penalty),0) s FROM delay_compensation WHERE officer_id=?').get(o.id).s;

    const total = decided.total || 0;
    const onTimeRate = total ? Math.round((decided.on_time / total) * 100) : null;
    const rejectionRate = total ? Math.round((decided.rejected / total) * 100) : null;
    const overturnRate = appeals.total ? Math.round((appeals.overturned / appeals.total) * 100) : null;
    // Composite 0-100: on-time 50%, citizen rating 25%, appeals not overturned 25%; penalties for overdue files
    const composite = Math.max(0, Math.round(
      (onTimeRate ?? 100) * 0.5 +
      ((rating.avg ?? 4) / 5) * 100 * 0.25 +
      (100 - (overturnRate ?? 0)) * 0.25 -
      (pending.overdue || 0) * 5
    ));
    return {
      officer_id: o.id, name: o.name, dept_id: o.dept_id, dept_name: o.dept_name, dept_name_kn: o.dept_name_kn,
      is_dept_head: !!o.is_dept_head,
      decided: total, pending: pending.c || 0, overdue: pending.overdue || 0, escalated_away: escalatedAway,
      on_time_rate: onTimeRate, rejection_rate: rejectionRate,
      avg_hours: decided.avg_hours ? Math.round(decided.avg_hours) : null,
      appeals: appeals.total || 0, appeals_overturned: appeals.overturned || 0, overturn_rate: overturnRate,
      rating: rating.avg ? +rating.avg.toFixed(1) : null, ratings: rating.n,
      penalties: penalty, score: composite,
    };
  }).sort((a, b) => b.score - a.score);
}

router.get('/scorecard/officers', wrap((req, res) => {
  res.json(officerScorecards(getDb()));
}));

router.get('/scorecard/departments', wrap((req, res) => {
  const db = getDb();
  const cards = officerScorecards(db);
  const depts = db.prepare('SELECT id, name, name_kn FROM departments').all();
  const out = depts.map(d => {
    const files = db.prepare(`SELECT COUNT(*) total,
        SUM(CASE WHEN status IN ('approved','rejected','closed') THEN 1 ELSE 0 END) decided,
        SUM(CASE WHEN status IN ('approved','rejected','closed') AND (julianday(COALESCE(closed_at,updated_at))-julianday(created_at))*24 <= sla_hours THEN 1 ELSE 0 END) on_time,
        SUM(CASE WHEN status IN ('submitted','under_review','escalated') AND (julianday('now')-julianday(created_at))*24 > sla_hours THEN 1 ELSE 0 END) overdue,
        SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) rejected
      FROM files WHERE dept_id=?`).get(d.id);
    const comp = db.prepare(`SELECT COALESCE(SUM(dc.citizen_amount),0) s FROM delay_compensation dc JOIN files f ON f.id=dc.file_id WHERE f.dept_id=?`).get(d.id).s;
    const grv = db.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN status IN ('resolved','closed') THEN 1 ELSE 0 END) resolved FROM grievances WHERE dept_id=?`).get(d.id);
    const officers = cards.filter(c => c.dept_id === d.id);
    return {
      dept_id: d.id, name: d.name, name_kn: d.name_kn,
      files: files.total || 0, decided: files.decided || 0, overdue: files.overdue || 0,
      on_time_rate: files.decided ? Math.round((files.on_time / files.decided) * 100) : null,
      rejection_rate: files.decided ? Math.round((files.rejected / files.decided) * 100) : null,
      compensation_owed: comp,
      grievances: grv.total || 0, grievances_resolved: grv.resolved || 0,
      officer_count: officers.length,
      score: officers.length ? Math.round(officers.reduce((s, o) => s + o.score, 0) / officers.length) : null,
    };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  res.json(out.map((d, i) => ({ ...d, rank: i + 1 })));
}));

// ── Delegation log ───────────────────────────────────────────────────────────
router.get('/delegations', authenticate, authorize('officer', 'admin', 'auditor'), wrap((req, res) => {
  const rows = getDb().prepare(`SELECT dl.*, o.name AS officer_name, s.name AS substitute_name, c.name AS created_by_name,
      CASE WHEN dl.revoked_at IS NULL AND dl.start_date<=date('now') AND dl.end_date>=date('now') THEN 1 ELSE 0 END AS active
    FROM delegations dl JOIN users o ON o.id=dl.officer_id JOIN users s ON s.id=dl.substitute_id
    LEFT JOIN users c ON c.id=dl.created_by ORDER BY dl.start_date DESC`).all();
  res.json(rows);
}));

router.get('/officers', authenticate, wrap((req, res) => {
  res.json(getDb().prepare(`SELECT u.id, u.name, u.dept_id, u.is_dept_head, u.supervisor_id, d.name AS dept_name
    FROM users u LEFT JOIN departments d ON d.id=u.dept_id WHERE u.role='officer' AND u.is_active=1 ORDER BY u.dept_id, u.name`).all());
}));

router.post('/delegations', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const db = getDb();
  const { substitute_id, start_date, end_date, reason } = req.body;
  const officer_id = req.user.role === 'admin' ? (req.body.officer_id || req.user.id) : req.user.id;
  if (!substitute_id || !start_date || !end_date || !reason) return res.status(400).json({ error: 'substitute_id, start_date, end_date and reason are required' });
  if (Number(substitute_id) === Number(officer_id)) return res.status(400).json({ error: 'An officer cannot delegate to themself' });
  if (end_date < start_date) return res.status(400).json({ error: 'End date is before start date' });
  const sub = db.prepare("SELECT * FROM users WHERE id=? AND role='officer' AND is_active=1").get(substitute_id);
  if (!sub) return res.status(400).json({ error: 'Substitute must be an active officer' });
  const overlap = db.prepare(`SELECT id FROM delegations WHERE officer_id=? AND revoked_at IS NULL AND NOT (end_date < ? OR start_date > ?)`)
    .get(officer_id, start_date, end_date);
  if (overlap) return res.status(409).json({ error: 'There is already a delegation for these dates' });
  // Prevent chains: the substitute may not be away during the same period
  const subAway = db.prepare(`SELECT id FROM delegations WHERE officer_id=? AND revoked_at IS NULL AND NOT (end_date < ? OR start_date > ?)`)
    .get(substitute_id, start_date, end_date);
  if (subAway) return res.status(409).json({ error: 'The substitute is also on leave during these dates' });

  const r = db.prepare('INSERT INTO delegations (officer_id, substitute_id, start_date, end_date, reason, created_by) VALUES (?,?,?,?,?,?)')
    .run(officer_id, substitute_id, start_date, end_date, reason, req.user.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'DELEGATION_CREATE', entity_type: 'user',
    entity_id: Number(officer_id), payload: { substitute_id: Number(substitute_id), start_date, end_date, reason } });
  res.status(201).json({ id: r.lastInsertRowid });
}));

router.patch('/delegations/:id/revoke', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const db = getDb();
  const d = db.prepare('SELECT * FROM delegations WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Not found' });
  if (req.user.role === 'officer' && d.officer_id !== req.user.id) return res.status(403).json({ error: 'Not your delegation' });
  db.prepare('UPDATE delegations SET revoked_at=CURRENT_TIMESTAMP WHERE id=?').run(d.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'DELEGATION_REVOKE', entity_type: 'user',
    entity_id: d.officer_id, payload: { delegation_id: d.id } });
  res.json({ success: true });
}));

// ── Whistleblower channel ────────────────────────────────────────────────────
// No login, no user id, no IP stored. The tip text is AES-GCM encrypted with a key
// outside the DB and can only be decrypted through the auditor-only endpoint.
const TIP_CATEGORIES = ['bribery', 'fraud', 'tender_rigging', 'ghost_beneficiary', 'misuse_of_funds', 'harassment', 'other'];
const receiptHash = code => crypto.createHash('sha256').update(String(code).trim().toUpperCase()).digest('hex');

router.post('/whistleblower', wrap((req, res) => {
  const { category, dept_id, message, evidence_description } = req.body;
  if (!TIP_CATEGORIES.includes(category)) return res.status(400).json({ error: 'Invalid category' });
  if (!message || message.trim().length < 20) return res.status(400).json({ error: 'Please describe what happened (20+ characters)' });
  const db = getDb();
  const code = 'WB-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  const sealed = seal({ message, evidence_description: evidence_description || '', submitted_at: new Date().toISOString() }, 'WHISTLE_KEY');
  const r = db.prepare('INSERT INTO whistleblower_tips (receipt_hash, category, dept_id, sealed_payload) VALUES (?,?,?,?)')
    .run(receiptHash(code), category, dept_id || null, sealed);
  writeBlock({ actor_id: null, actor_email: 'anonymous', action_type: 'WHISTLEBLOWER_TIP', entity_type: 'tip',
    entity_id: r.lastInsertRowid, payload: { category, dept_id: dept_id || null } });
  db.prepare(`INSERT INTO alerts (type,severity,message,entity_type,entity_id) VALUES (?,?,?,?,?)`)
    .run('whistleblower_tip', 'high', `New anonymous ${category.replace(/_/g, ' ')} tip received — auditor review needed`, 'tip', r.lastInsertRowid);
  res.status(201).json({ receipt_code: code, message: 'Tip received. Keep this code to check its status. It is the only link to your tip.' });
}));

router.get('/whistleblower/status/:code', wrap((req, res) => {
  const t = getDb().prepare('SELECT category, status, public_note, created_at, updated_at FROM whistleblower_tips WHERE receipt_hash=?')
    .get(receiptHash(req.params.code));
  if (!t) return res.status(404).json({ error: 'No tip found for this code' });
  res.json(t);
}));

router.get('/whistleblower', authenticate, authorize('auditor'), wrap((req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT t.*, d.name AS dept_name FROM whistleblower_tips t LEFT JOIN departments d ON d.id=t.dept_id ORDER BY t.id DESC`).all();
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'WHISTLEBLOWER_ACCESS', entity_type: 'tip',
    entity_id: null, payload: { count: rows.length } });
  res.json(rows.map(({ sealed_payload, receipt_hash, ...t }) => {
    let content = null;
    try { content = unseal(sealed_payload, 'WHISTLE_KEY'); } catch { content = { message: '[cannot decrypt — key mismatch]' }; }
    return { ...t, ...content };
  }));
}));

router.patch('/whistleblower/:id', authenticate, authorize('auditor'), wrap((req, res) => {
  const { status, public_note } = req.body;
  if (!['received', 'under_investigation', 'action_taken', 'closed'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  getDb().prepare('UPDATE whistleblower_tips SET status=?, public_note=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(status, public_note || null, req.params.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'WHISTLEBLOWER_UPDATE', entity_type: 'tip',
    entity_id: Number(req.params.id), payload: { status } });
  res.json({ success: true });
}));

// ── Notifications ────────────────────────────────────────────────────────────
router.get('/notifications', authenticate, wrap((req, res) => {
  res.json(getDb().prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id));
}));

// ── SLA engine (also runs every 15 minutes) ─────────────────────────────────
router.post('/sla/run', authenticate, authorize('admin'), wrap((req, res) => {
  res.json(runSla());
}));

module.exports = router;
module.exports.TIP_CATEGORIES = TIP_CATEGORIES;
