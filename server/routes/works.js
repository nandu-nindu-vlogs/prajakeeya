/**
 * Responsibility features for public works:
 *   - Project milestones with geotagged, time-stamped photo proof
 *   - Officer inspection (verify / reject) of each milestone
 *   - Contractor performance score and debarment (blacklist)
 *   - Beneficial ownership declarations and conflict checks
 */
const express = require('express');
const wrap = require('../middleware/wrap');
const { getDb } = require('../db/schema');
const { authenticate, authorize } = require('../middleware/auth');
const { writeBlock } = require('../services/ledger');
const { upload, saveUpload } = require('./uploads');
const { distanceKm } = require('../services/exif');
const { scoreContractor, activeDebarment, enforceDebarments, DEBAR_THRESHOLD } = require('../services/contractors');
const { contractorFlags, tenderFlags } = require('../services/ownership');

const router = express.Router();
const MAX_DISTANCE_KM = 2;

// ── Milestones ───────────────────────────────────────────────────────────────
function milestoneView(db, m, project) {
  const proof = m.proof_upload_id ? db.prepare('SELECT * FROM uploads WHERE id=?').get(m.proof_upload_id) : null;
  let distance = null;
  if (proof && proof.lat != null && project && project.lat != null) {
    distance = +distanceKm(proof.lat, proof.lng, project.lat, project.lng).toFixed(2);
  }
  return {
    ...m,
    proof: proof ? { ...proof, url: `/api/uploads/${proof.id}/file`, distance_km: distance,
      on_site: distance == null ? null : distance <= MAX_DISTANCE_KM } : null,
  };
}

router.get('/projects/:id/milestones', wrap((req, res) => {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id=?').get(req.params.id);
  if (!project) return res.json([]);
  const rows = db.prepare(`SELECT m.*, u.name AS verified_by_name FROM project_milestones m
    LEFT JOIN users u ON u.id=m.verified_by WHERE m.project_id=? ORDER BY m.seq`).all(req.params.id);
  res.json(rows.map(m => milestoneView(db, m, project)));
}));

router.post('/projects/:id/milestones', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const { title, amount, due_date } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id=?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const seq = (db.prepare('SELECT MAX(seq) m FROM project_milestones WHERE project_id=?').get(project.id).m || 0) + 1;
  const r = db.prepare('INSERT INTO project_milestones (project_id, seq, title, amount, due_date) VALUES (?,?,?,?,?)')
    .run(project.id, seq, title, parseFloat(amount) || 0, due_date || null);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'MILESTONE_CREATE', entity_type: 'project',
    entity_id: project.id, payload: { milestone_id: r.lastInsertRowid, title, amount } });
  res.status(201).json({ id: r.lastInsertRowid });
}));

// Contractor submits proof (multipart: file, note, lat, lng, captured_at)
router.post('/milestones/:id/proof', authenticate, authorize('contractor'), (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const db = getDb();
      const m = db.prepare('SELECT * FROM project_milestones WHERE id=?').get(req.params.id);
      if (!m) return res.status(404).json({ error: 'Milestone not found' });
      const project = db.prepare('SELECT * FROM projects WHERE id=?').get(m.project_id);
      if (project.contractor_id !== req.user.id) return res.status(403).json({ error: 'Not your project' });
      if (!['pending', 'rejected'].includes(m.status)) return res.status(400).json({ error: `Milestone is already ${m.status}` });
      if (!req.file || !req.file.mimetype.startsWith('image/')) return res.status(400).json({ error: 'A photo is required as proof' });

      const up = saveUpload(req, req.file, { ...req.body, entity_type: 'milestone', entity_id: m.id });
      if (up.lat == null) {
        return res.status(400).json({ error: 'The photo has no location. Turn on location (GPS) and try again.' });
      }
      let distance = null;
      if (project.lat != null) distance = distanceKm(up.lat, up.lng, project.lat, project.lng);

      db.prepare("UPDATE project_milestones SET status='proof_submitted', proof_upload_id=?, proof_note=? WHERE id=?")
        .run(up.id, req.body.note || null, m.id);
      db.prepare(`INSERT INTO project_updates (project_id, actor_id, actor_name, actor_role, update_type, description, upload_id, milestone_id)
        VALUES (?,?,?,?,?,?,?,?)`).run(project.id, req.user.id, req.user.name, 'contractor', 'photo',
        `Proof submitted for milestone "${m.title}"${req.body.note ? ': ' + req.body.note : ''}`, up.id, m.id);
      writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'MILESTONE_PROOF', entity_type: 'project',
        entity_id: project.id, payload: { milestone_id: m.id, upload_id: up.id, sha256: up.sha256, lat: up.lat, lng: up.lng,
          distance_km: distance == null ? null : +distance.toFixed(2) } });
      if (distance != null && distance > MAX_DISTANCE_KM) {
        db.prepare(`INSERT INTO alerts (type,severity,message,entity_type,entity_id) VALUES (?,?,?,?,?)`)
          .run('proof_off_site', 'high', `Milestone "${m.title}" proof photo taken ${distance.toFixed(1)} km from the project site`, 'project', project.id);
      }
      res.status(201).json({ success: true, upload: { ...up, url: `/api/uploads/${up.id}/file` },
        distance_km: distance == null ? null : +distance.toFixed(2),
        on_site: distance == null ? null : distance <= MAX_DISTANCE_KM });
    } catch (e) { next(e); }
  });
});

// Officer inspection
router.patch('/milestones/:id/inspect', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const { decision, note } = req.body;
  if (!['verified', 'rejected'].includes(decision)) return res.status(400).json({ error: 'decision must be verified or rejected' });
  if (decision === 'rejected' && (!note || note.trim().length < 5)) return res.status(400).json({ error: 'Say why the inspection failed' });
  const db = getDb();
  const m = db.prepare('SELECT * FROM project_milestones WHERE id=?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Milestone not found' });
  if (m.status !== 'proof_submitted') return res.status(400).json({ error: 'Proof must be submitted before inspection' });
  const proof = db.prepare('SELECT * FROM uploads WHERE id=?').get(m.proof_upload_id);
  if (proof && proof.owner_id === req.user.id) return res.status(403).json({ error: 'You cannot inspect your own proof' });

  db.prepare('UPDATE project_milestones SET status=?, verified_by=?, verified_at=CURRENT_TIMESTAMP, inspection_note=? WHERE id=?')
    .run(decision, req.user.id, note || null, m.id);
  if (decision === 'verified') {
    const all = db.prepare('SELECT COUNT(*) n, SUM(CASE WHEN status IN (\'verified\',\'paid\') THEN 1 ELSE 0 END) done FROM project_milestones WHERE project_id=?').get(m.project_id);
    const pct = Math.round((all.done / all.n) * 100);
    db.prepare('UPDATE projects SET completion_pct=MAX(completion_pct, ?), updated_at=CURRENT_TIMESTAMP WHERE id=?').run(pct, m.project_id);
  }
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: `MILESTONE_${decision.toUpperCase()}`,
    entity_type: 'project', entity_id: m.project_id, payload: { milestone_id: m.id, note } });
  if (decision === 'rejected') enforceDebarments();
  res.json({ success: true });
}));

// ── Contractor scores & debarment ───────────────────────────────────────────
router.get('/contractors', wrap((req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT u.id, u.name, cp.company_name, cp.contractor_type, cp.verified, cp.specialization
    FROM users u LEFT JOIN contractor_profiles cp ON cp.user_id=u.id WHERE u.role='contractor' ORDER BY cp.company_name`).all();
  res.json(rows.map(c => {
    const s = scoreContractor(c.id);
    const d = activeDebarment(c.id);
    const projects = db.prepare('SELECT COUNT(*) c FROM projects WHERE contractor_id=?').get(c.id).c;
    return { ...c, ...s, projects, debarred: !!d, debarment: d || null };
  }).sort((a, b) => b.score - a.score));
}));

router.get('/contractors/:id/debarments', wrap((req, res) => {
  res.json(getDb().prepare('SELECT * FROM contractor_debarments WHERE contractor_id=? ORDER BY id DESC').all(req.params.id));
}));

router.post('/contractors/:id/debar', authenticate, authorize('admin'), wrap((req, res) => {
  const { reason, end_date } = req.body;
  if (!reason) return res.status(400).json({ error: 'reason required' });
  const db = getDb();
  const c = db.prepare("SELECT * FROM users WHERE id=? AND role='contractor'").get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Contractor not found' });
  if (activeDebarment(c.id)) return res.status(409).json({ error: 'Already debarred' });
  const start = new Date().toISOString().slice(0, 10);
  db.prepare('INSERT INTO contractor_debarments (contractor_id, reason, automatic, start_date, end_date, created_by) VALUES (?,?,0,?,?,?)')
    .run(c.id, reason, start, end_date || null, req.user.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'CONTRACTOR_DEBARRED', entity_type: 'user',
    entity_id: c.id, payload: { reason, until: end_date || null, automatic: false } });
  res.status(201).json({ success: true });
}));

router.patch('/debarments/:id/lift', authenticate, authorize('admin'), wrap((req, res) => {
  const { reason } = req.body;
  if (!reason) return res.status(400).json({ error: 'Give a reason for lifting the debarment' });
  const db = getDb();
  const d = db.prepare('SELECT * FROM contractor_debarments WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE contractor_debarments SET lifted_at=CURRENT_TIMESTAMP, lifted_by=? WHERE id=?').run(req.user.id, d.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'DEBARMENT_LIFTED', entity_type: 'user',
    entity_id: d.contractor_id, payload: { debarment_id: d.id, reason } });
  res.json({ success: true });
}));

// Objection upheld (officer finds a citizen objection valid) — affects contractor score
router.patch('/objections/:id/uphold', authenticate, authorize('officer', 'admin'), wrap((req, res) => {
  const db = getDb();
  const o = db.prepare('SELECT * FROM project_objections WHERE id=?').get(req.params.id);
  if (!o) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE project_objections SET upheld=1 WHERE id=?').run(o.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'OBJECTION_UPHELD', entity_type: 'project',
    entity_id: o.project_id, payload: { objection_id: o.id } });
  enforceDebarments();
  res.json({ success: true });
}));

// ── Beneficial ownership ─────────────────────────────────────────────────────
router.get('/ownership/me', authenticate, authorize('contractor'), wrap((req, res) => {
  res.json({
    owners: getDb().prepare('SELECT * FROM beneficial_owners WHERE contractor_id=?').all(req.user.id),
    flags: contractorFlags(req.user.id),
  });
}));

router.put('/ownership/me', authenticate, authorize('contractor'), wrap((req, res) => {
  const { owners } = req.body;
  if (!Array.isArray(owners) || !owners.length) return res.status(400).json({ error: 'Declare at least one owner' });
  const total = owners.reduce((s, o) => s + (parseFloat(o.share_pct) || 0), 0);
  if (total > 100.01) return res.status(400).json({ error: 'Ownership shares add up to more than 100%' });
  for (const o of owners) if (!o.owner_name) return res.status(400).json({ error: 'Every owner needs a name' });
  const db = getDb();
  db.transaction(() => {
    db.prepare('DELETE FROM beneficial_owners WHERE contractor_id=?').run(req.user.id);
    const ins = db.prepare('INSERT INTO beneficial_owners (contractor_id, owner_name, id_number, share_pct, relation) VALUES (?,?,?,?,?)');
    owners.forEach(o => ins.run(req.user.id, o.owner_name, o.id_number || null, parseFloat(o.share_pct) || 0, o.relation || null));
  })();
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'OWNERSHIP_DECLARED', entity_type: 'user',
    entity_id: req.user.id, payload: { owners: owners.map(o => ({ name: o.owner_name, share_pct: o.share_pct })) } });
  res.json({ success: true, flags: contractorFlags(req.user.id) });
}));

// Public register of declared owners (id numbers masked)
router.get('/ownership', wrap((req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT bo.*, cp.company_name FROM beneficial_owners bo
    LEFT JOIN contractor_profiles cp ON cp.user_id=bo.contractor_id ORDER BY cp.company_name`).all();
  res.json(rows.map(r => ({ ...r, id_number: r.id_number ? '••••' + String(r.id_number).slice(-4) : null })));
}));

router.get('/ownership/flags', authenticate, authorize('admin', 'auditor'), wrap((req, res) => {
  const db = getDb();
  const tenders = db.prepare('SELECT id, title, status FROM tenders ORDER BY id DESC').all();
  const out = [];
  for (const t of tenders) for (const f of tenderFlags(t.id)) out.push({ ...f, tender_title: t.title, tender_status: t.status });
  res.json(out);
}));

module.exports = router;
module.exports.DEBAR_THRESHOLD = DEBAR_THRESHOLD;
