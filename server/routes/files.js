const wrap = require('../middleware/wrap');
const express = require('express');
const { getDb } = require('../db/schema');
const { authenticate, authorize } = require('../middleware/auth');
const { writeBlock } = require('../services/ledger');
const { notify } = require('../services/notify');

const router = express.Router();
const CLOSED = ['approved', 'rejected', 'closed'];

/** Officers whose work `officerId` is currently covering (delegation log), plus themself. */
function coveredOfficers(db, officerId) {
  const today = new Date().toISOString().slice(0, 10);
  const rows = db.prepare(`SELECT officer_id FROM delegations WHERE substitute_id=? AND revoked_at IS NULL
    AND start_date<=? AND end_date>=?`).all(officerId, today, today);
  return [officerId, ...rows.map(r => r.officer_id)];
}

// GET /api/files/rejection-reasons — the fixed list a rejection must cite
router.get('/rejection-reasons', wrap((req, res) => {
  res.json(getDb().prepare('SELECT * FROM rejection_reasons ORDER BY code').all());
}));

// GET /api/files/public/stats — public transparency stats
router.get('/public/stats', wrap((req, res) => {
  const db = getDb();
  const stats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected,
      SUM(CASE WHEN status IN ('submitted','under_review','escalated') THEN 1 ELSE 0 END) as pending,
      AVG(CASE WHEN status = 'approved'
          THEN (julianday(updated_at) - julianday(created_at)) * 24 END) as avg_resolution_hours
    FROM files
  `).get();
  res.json(stats);
}));

// GET /api/files/appeals — appeals relevant to the current user
router.get('/appeals/list', authenticate, wrap((req, res) => {
  const db = getDb();
  const { role, id } = req.user;
  let where = '1=1', params = [];
  if (role === 'citizen') { where = 'a.citizen_id=?'; params = [id]; }
  else if (role === 'officer') { where = '(a.appellate_officer_id=? OR a.original_officer_id=?)'; params = [id, id]; }
  const rows = db.prepare(`
    SELECT a.*, f.title AS file_title, c.name AS citizen_name, o.name AS original_officer_name, ap.name AS appellate_officer_name
    FROM appeals a JOIN files f ON f.id=a.file_id
    LEFT JOIN users c ON c.id=a.citizen_id
    LEFT JOIN users o ON o.id=a.original_officer_id
    LEFT JOIN users ap ON ap.id=a.appellate_officer_id
    WHERE ${where} ORDER BY a.created_at DESC`).all(...params);
  res.json(rows);
}));

// GET /api/files/compensation/list — delay compensation register
router.get('/compensation/list', authenticate, wrap((req, res) => {
  const db = getDb();
  const { role, id } = req.user;
  let where = '1=1', params = [];
  if (role === 'citizen') { where = 'dc.citizen_id=?'; params = [id]; }
  else if (role === 'officer') { where = 'dc.officer_id=?'; params = [id]; }
  const rows = db.prepare(`
    SELECT dc.*, f.title AS file_title, f.status AS file_status, c.name AS citizen_name, o.name AS officer_name
    FROM delay_compensation dc JOIN files f ON f.id=dc.file_id
    LEFT JOIN users c ON c.id=dc.citizen_id LEFT JOIN users o ON o.id=dc.officer_id
    WHERE ${where} ORDER BY dc.updated_at DESC`).all(...params);
  const totals = rows.reduce((t, r) => ({
    citizen_owed: t.citizen_owed + (r.status !== 'paid' ? r.citizen_amount : 0),
    citizen_paid: t.citizen_paid + (r.status === 'paid' ? r.citizen_amount : 0),
    officer_penalties: t.officer_penalties + r.officer_penalty,
  }), { citizen_owed: 0, citizen_paid: 0, officer_penalties: 0 });
  res.json({ rows, totals });
}));

// PATCH /api/files/compensation/:id/pay — admin records payment to the citizen
router.patch('/compensation/:id/pay', authenticate, authorize('admin'), wrap((req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM delay_compensation WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Not found' });
  if (row.status !== 'payable') return res.status(400).json({ error: 'Only payable compensation can be paid (the file must be closed first)' });
  db.prepare("UPDATE delay_compensation SET status='paid', paid_at=CURRENT_TIMESTAMP WHERE id=?").run(row.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'COMPENSATION_PAID', entity_type: 'file',
    entity_id: row.file_id, payload: { amount: row.citizen_amount, officer_penalty: row.officer_penalty, officer_id: row.officer_id } });
  notify(row.citizen_id, `Delay compensation of Rs ${row.citizen_amount} for application #${row.file_id} has been paid.`,
    `ಅರ್ಜಿ #${row.file_id} ವಿಳಂಬಕ್ಕೆ ₹${row.citizen_amount} ಪರಿಹಾರ ಪಾವತಿಸಲಾಗಿದೆ.`);
  res.json({ success: true });
}));

// PATCH /api/files/appeals/:id/decide — appellate officer decides
router.patch('/appeals/:id/decide', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const { decision, note } = req.body;
  if (!['upheld', 'overturned'].includes(decision)) return res.status(400).json({ error: 'decision must be upheld or overturned' });
  if (!note || note.trim().length < 10) return res.status(400).json({ error: 'A reasoned decision note (10+ characters) is required' });
  const db = getDb();
  const a = db.prepare('SELECT * FROM appeals WHERE id=?').get(req.params.id);
  if (!a) return res.status(404).json({ error: 'Appeal not found' });
  if (a.status !== 'pending') return res.status(400).json({ error: 'Appeal already decided' });
  if (req.user.role === 'officer' && a.appellate_officer_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the assigned appellate officer can decide this appeal' });
  }
  if (req.user.id === a.original_officer_id) {
    return res.status(403).json({ error: 'The officer who rejected the file cannot decide its appeal' });
  }
  const file = db.prepare('SELECT * FROM files WHERE id=?').get(a.file_id);
  db.prepare('UPDATE appeals SET status=?, decision_note=?, decided_at=CURRENT_TIMESTAMP WHERE id=?').run(decision, note, a.id);
  if (decision === 'overturned') {
    db.prepare("UPDATE files SET status='approved', officer_id=?, updated_at=CURRENT_TIMESTAMP, closed_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(req.user.id, a.file_id);
    db.prepare(`INSERT INTO file_actions (file_id, actor_id, action, note, from_status, to_status) VALUES (?,?,?,?,?,?)`)
      .run(a.file_id, req.user.id, 'appeal_overturned', note, file.status, 'approved');
  } else {
    db.prepare(`INSERT INTO file_actions (file_id, actor_id, action, note, from_status, to_status) VALUES (?,?,?,?,?,?)`)
      .run(a.file_id, req.user.id, 'appeal_upheld', note, file.status, file.status);
  }
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: `APPEAL_${decision.toUpperCase()}`,
    entity_type: 'file', entity_id: a.file_id, payload: { appeal_id: a.id, note } });
  notify(a.citizen_id,
    decision === 'overturned' ? `Your appeal on application #${a.file_id} succeeded. The application is now approved.`
      : `Your appeal on application #${a.file_id} was not accepted. Reason: ${note}`,
    decision === 'overturned' ? `ಅರ್ಜಿ #${a.file_id} ಮೇಲಿನ ನಿಮ್ಮ ಮೇಲ್ಮನವಿ ಯಶಸ್ವಿಯಾಗಿದೆ. ಅರ್ಜಿ ಅನುಮೋದನೆಯಾಗಿದೆ.`
      : `ಅರ್ಜಿ #${a.file_id} ಮೇಲಿನ ನಿಮ್ಮ ಮೇಲ್ಮನವಿ ಸ್ವೀಕೃತವಾಗಿಲ್ಲ. ಕಾರಣ: ${note}`);
  res.json({ success: true });
}));

// GET /api/files — list (role-filtered)
router.get('/', authenticate, wrap((req, res) => {
  const db = getDb();
  let rows;
  const { role, id, dept_id } = req.user;

  if (role === 'citizen') {
    rows = db.prepare(`
      SELECT f.*, u.name as officer_name, d.name as dept_name
      FROM files f
      LEFT JOIN users u ON u.id = f.officer_id
      LEFT JOIN departments d ON d.id = f.dept_id
      WHERE f.citizen_id = ?
      ORDER BY f.created_at DESC
    `).all(id);
  } else if (role === 'officer') {
    const covered = coveredOfficers(db, id);
    rows = db.prepare(`
      SELECT f.*, u.name as citizen_name, d.name as dept_name, o.name as officer_name
      FROM files f
      LEFT JOIN users u ON u.id = f.citizen_id
      LEFT JOIN users o ON o.id = f.officer_id
      LEFT JOIN departments d ON d.id = f.dept_id
      WHERE f.officer_id IN (${covered.map(() => '?').join(',')}) OR (f.officer_id IS NULL AND f.dept_id = ?)
      ORDER BY f.created_at DESC
    `).all(...covered, dept_id);
  } else {
    rows = db.prepare(`
      SELECT f.*, c.name as citizen_name, o.name as officer_name, d.name as dept_name
      FROM files f
      LEFT JOIN users c ON c.id = f.citizen_id
      LEFT JOIN users o ON o.id = f.officer_id
      LEFT JOIN departments d ON d.id = f.dept_id
      ORDER BY f.created_at DESC
    `).all();
  }
  res.json(rows);
}));

// GET /api/files/:id — detail with actions, compensation, appeal, rating
router.get('/:id', authenticate, wrap((req, res) => {
  const db = getDb();
  const file = db.prepare(`
    SELECT f.*, c.name as citizen_name, c.email as citizen_email,
           o.name as officer_name, d.name as dept_name, d.name_kn as dept_name_kn,
           s.name as service_name, s.name_kn as service_name_kn,
           rr.title as rejection_title, rr.title_kn as rejection_title_kn, rr.rule_ref as rejection_rule
    FROM files f
    LEFT JOIN users c ON c.id = f.citizen_id
    LEFT JOIN users o ON o.id = f.officer_id
    LEFT JOIN departments d ON d.id = f.dept_id
    LEFT JOIN services s ON s.id = f.service_id
    LEFT JOIN rejection_reasons rr ON rr.code = f.rejection_code
    WHERE f.id = ?
  `).get(req.params.id);

  if (!file) return res.status(404).json({ error: 'File not found' });
  if (req.user.role === 'citizen' && file.citizen_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const actions = db.prepare(`
    SELECT fa.*, u.name as actor_name, u.role as actor_role
    FROM file_actions fa JOIN users u ON u.id = fa.actor_id
    WHERE fa.file_id = ?
    ORDER BY fa.created_at ASC, fa.id ASC
  `).all(req.params.id);

  const hoursElapsed = (Date.now() - new Date(file.created_at).getTime()) / 3600000;
  const sla_remaining = Math.max(0, file.sla_hours - hoursElapsed);
  const sla_breached = hoursElapsed > file.sla_hours && !CLOSED.includes(file.status);

  const compensation = db.prepare(`SELECT dc.*, o.name AS officer_name FROM delay_compensation dc
    LEFT JOIN users o ON o.id=dc.officer_id WHERE dc.file_id=?`).get(file.id) || null;
  const appeal = db.prepare(`SELECT a.*, ap.name AS appellate_officer_name FROM appeals a
    LEFT JOIN users ap ON ap.id=a.appellate_officer_id WHERE a.file_id=? ORDER BY a.id DESC LIMIT 1`).get(file.id) || null;
  const rating = db.prepare('SELECT * FROM officer_ratings WHERE file_id=?').get(file.id) || null;

  res.json({ ...file, actions, sla_remaining: Math.round(sla_remaining), sla_breached, compensation, appeal, rating });
}));

// POST /api/files — citizen submits (optionally against a charter service)
router.post('/', authenticate, authorize('citizen'), wrap((req, res) => {
  const { title, description, category, dept_id, service_id } = req.body;
  const db = getDb();
  let svc = null;
  if (service_id) {
    svc = db.prepare('SELECT * FROM services WHERE id=?').get(service_id);
    if (!svc) return res.status(400).json({ error: 'Unknown service' });
  }
  const finalTitle = title || (svc && svc.name);
  const finalCategory = category || (svc && svc.category);
  if (!finalTitle || !finalCategory) return res.status(400).json({ error: 'Title and category required' });

  const result = db.prepare(
    `INSERT INTO files (title, description, category, citizen_id, dept_id, status, service_id, sla_hours) VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)`
  ).run(finalTitle, description || '', finalCategory, req.user.id, (svc && svc.dept_id) || dept_id || 1,
        svc ? svc.id : null, svc ? svc.sla_hours : 48);

  const fileId = result.lastInsertRowid;

  db.prepare(
    `INSERT INTO file_actions (file_id, actor_id, action, note, to_status) VALUES (?, ?, 'submitted', ?, 'submitted')`
  ).run(fileId, req.user.id, 'Application submitted by citizen');

  writeBlock({
    actor_id: req.user.id, actor_email: req.user.email, action_type: 'FILE_SUBMIT',
    entity_type: 'file', entity_id: fileId,
    payload: { title: finalTitle, category: finalCategory, dept_id, service_id: svc ? svc.id : null },
  });
  notify(req.user.id, `Application #${fileId} received. It must be decided within ${svc ? svc.sla_hours : 48} hours.`,
    `ಅರ್ಜಿ #${fileId} ಸ್ವೀಕರಿಸಲಾಗಿದೆ. ${svc ? svc.sla_hours : 48} ಗಂಟೆಗಳೊಳಗೆ ತೀರ್ಮಾನವಾಗಬೇಕು.`);

  res.status(201).json({ id: fileId, message: 'Application submitted successfully' });
}));

// PATCH /api/files/:id/action — officer acts
router.patch('/:id/action', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const { action, note, rejection_code } = req.body;
  const validActions = { approve: 'approved', reject: 'rejected', review: 'under_review', escalate: 'escalated' };
  if (!validActions[action]) return res.status(400).json({ error: 'Invalid action' });

  const db = getDb();
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(req.params.id);
  if (!file) return res.status(404).json({ error: 'File not found' });
  if (CLOSED.includes(file.status)) {
    return res.status(400).json({ error: 'File is already closed' });
  }

  // Officers may act only on files assigned to them, files they cover by delegation, or unassigned files of their department
  if (req.user.role === 'officer') {
    const covered = coveredOfficers(db, req.user.id);
    const allowed = covered.includes(file.officer_id) || (file.officer_id == null && file.dept_id === req.user.dept_id);
    if (!allowed) return res.status(403).json({ error: 'This file is assigned to another officer' });
  }

  // Reasoned rejection: must cite a rule from the fixed list
  let reason = null;
  if (action === 'reject') {
    if (!rejection_code) return res.status(400).json({ error: 'A rejection must cite a rule from the list of rejection reasons' });
    reason = db.prepare('SELECT * FROM rejection_reasons WHERE code=?').get(rejection_code);
    if (!reason) return res.status(400).json({ error: 'Unknown rejection reason' });
  }

  const newStatus = validActions[action];
  const now = new Date().toISOString();
  const closing = CLOSED.includes(newStatus);

  db.prepare(
    `UPDATE files SET status = ?, officer_id = ?, updated_at = ?, rejection_code = COALESCE(?, rejection_code),
       closed_at = CASE WHEN ? THEN ? ELSE closed_at END WHERE id = ?`
  ).run(newStatus, req.user.id, now, reason ? reason.code : null, closing ? 1 : 0, now, file.id);

  const fullNote = reason ? `[${reason.code} · ${reason.rule_ref}] ${reason.title}${note ? ' — ' + note : ''}` : (note || '');
  db.prepare(
    `INSERT INTO file_actions (file_id, actor_id, action, note, from_status, to_status) VALUES (?,?,?,?,?,?)`
  ).run(file.id, req.user.id, action, fullNote, file.status, newStatus);

  writeBlock({
    actor_id: req.user.id, actor_email: req.user.email,
    action_type: `FILE_${action.toUpperCase()}`, entity_type: 'file', entity_id: file.id,
    payload: { note, from: file.status, to: newStatus, rejection_code: reason ? reason.code : undefined },
  });

  if (closing) {
    notify(file.citizen_id,
      `Application #${file.id} has been ${newStatus}.` + (reason ? ` Reason: ${reason.title} (${reason.rule_ref}). You may appeal.` : ''),
      `ಅರ್ಜಿ #${file.id} ${newStatus === 'approved' ? 'ಅನುಮೋದನೆಯಾಗಿದೆ' : 'ತಿರಸ್ಕೃತವಾಗಿದೆ'}.` + (reason ? ` ಕಾರಣ: ${reason.title_kn}. ನೀವು ಮೇಲ್ಮನವಿ ಸಲ್ಲಿಸಬಹುದು.` : ''));
  }

  res.json({ success: true, new_status: newStatus });
}));

// POST /api/files/:id/appeal — citizen appeals a rejection to a different officer
router.post('/:id/appeal', authenticate, authorize('citizen'), wrap((req, res) => {
  const { grounds } = req.body;
  if (!grounds || grounds.trim().length < 10) return res.status(400).json({ error: 'Explain your grounds for appeal (10+ characters)' });
  const db = getDb();
  const file = db.prepare('SELECT * FROM files WHERE id=?').get(req.params.id);
  if (!file || file.citizen_id !== req.user.id) return res.status(404).json({ error: 'File not found' });
  if (file.status !== 'rejected') return res.status(400).json({ error: 'Only rejected applications can be appealed' });
  if (db.prepare('SELECT id FROM appeals WHERE file_id=?').get(file.id)) return res.status(409).json({ error: 'An appeal has already been filed for this application' });

  const original = file.officer_id;
  const origUser = original ? db.prepare('SELECT * FROM users WHERE id=?').get(original) : null;
  // Appellate authority: original officer's supervisor, else the department head, else any other officer in the department
  let appellate = null;
  if (origUser && origUser.supervisor_id && origUser.supervisor_id !== original) appellate = origUser.supervisor_id;
  if (!appellate) appellate = db.prepare("SELECT id FROM users WHERE role='officer' AND is_dept_head=1 AND dept_id=? AND id!=? AND is_active=1").get(file.dept_id, original || 0)?.id;
  if (!appellate) appellate = db.prepare("SELECT id FROM users WHERE role='officer' AND id!=? AND is_active=1 ORDER BY (dept_id=?) DESC, id LIMIT 1").get(original || 0, file.dept_id)?.id;
  if (!appellate || appellate === original) return res.status(500).json({ error: 'No independent appellate officer available' });

  const r = db.prepare(`INSERT INTO appeals (file_id, citizen_id, original_officer_id, appellate_officer_id, grounds) VALUES (?,?,?,?,?)`)
    .run(file.id, req.user.id, original, appellate, grounds);
  db.prepare(`INSERT INTO file_actions (file_id, actor_id, action, note, from_status, to_status) VALUES (?,?,?,?,?,?)`)
    .run(file.id, req.user.id, 'appeal_filed', grounds, file.status, file.status);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'APPEAL_FILED', entity_type: 'file',
    entity_id: file.id, payload: { appeal_id: r.lastInsertRowid, appellate_officer_id: appellate } });
  res.status(201).json({ id: r.lastInsertRowid, message: 'Appeal filed with an independent officer' });
}));

// POST /api/files/:id/rate — citizen rates the officer after a decision
router.post('/:id/rate', authenticate, authorize('citizen'), wrap((req, res) => {
  const rating = parseInt(req.body.rating, 10);
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'rating must be 1 to 5' });
  const db = getDb();
  const file = db.prepare('SELECT * FROM files WHERE id=?').get(req.params.id);
  if (!file || file.citizen_id !== req.user.id) return res.status(404).json({ error: 'File not found' });
  if (!CLOSED.includes(file.status) || !file.officer_id) return res.status(400).json({ error: 'You can rate only after a decision' });
  try {
    db.prepare('INSERT INTO officer_ratings (file_id, citizen_id, officer_id, rating, comment) VALUES (?,?,?,?,?)')
      .run(file.id, req.user.id, file.original_officer_id || file.officer_id, rating, req.body.comment || null);
  } catch {
    return res.status(409).json({ error: 'You have already rated this application' });
  }
  res.status(201).json({ success: true });
}));

module.exports = router;
