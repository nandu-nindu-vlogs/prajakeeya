/**
 * Evidence uploads: photos and documents attached to project updates, milestones,
 * goods receipts, files and grievances. Each file's SHA-256 is written to the
 * ledger so a later swap of the stored file is detectable. JPEG photos have their
 * EXIF GPS position and capture time read on the server; the browser's location
 * is used only when the photo carries none.
 */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const wrap = require('../middleware/wrap');
const { getDb } = require('../db/schema');
const { authenticate, verifyToken } = require('../middleware/auth');
const { writeBlock } = require('../services/ledger');
const { readExif } = require('../services/exif');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf',
};
const ENTITY_TYPES = ['project', 'milestone', 'goods_receipt', 'file', 'grievance', 'project_update'];
// Evidence anyone may view (public works)
const PUBLIC_ENTITIES = ['project', 'milestone', 'project_update'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(ALLOWED[file.mimetype] ? null : new Error('Only JPEG, PNG, WebP or PDF files are allowed'), !!ALLOWED[file.mimetype]),
});

const router = express.Router();

function saveUpload(req, file, { entity_type, entity_id, lat, lng, captured_at }) {
  const db = getDb();
  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const filename = `${Date.now()}-${sha256.slice(0, 16)}${ALLOWED[file.mimetype]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), file.buffer);

  const exif = file.mimetype === 'image/jpeg' ? readExif(file.buffer) : null;
  let gps_source = null, la = null, ln = null;
  if (exif && exif.lat != null) { la = exif.lat; ln = exif.lng; gps_source = 'exif'; }
  else if (lat && lng && !isNaN(+lat) && !isNaN(+lng)) { la = +lat; ln = +lng; gps_source = 'device'; }
  const taken = (exif && exif.taken_at) || captured_at || null;

  const r = db.prepare(`INSERT INTO uploads (owner_id, entity_type, entity_id, filename, original_name, mime, size, sha256, lat, lng, captured_at, gps_source)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(req.user.id, entity_type, entity_id || null, filename,
    file.originalname, file.mimetype, file.size, sha256, la, ln, taken, gps_source);

  writeBlock({
    actor_id: req.user.id, actor_email: req.user.email, action_type: 'EVIDENCE_UPLOAD',
    entity_type: entity_type || 'upload', entity_id: entity_id ? Number(entity_id) : r.lastInsertRowid,
    payload: { upload_id: r.lastInsertRowid, sha256, lat: la, lng: ln, gps_source, captured_at: taken },
  });

  return db.prepare('SELECT * FROM uploads WHERE id=?').get(r.lastInsertRowid);
}

// POST /api/uploads  (multipart: file, entity_type, entity_id, lat, lng, captured_at)
router.post('/', authenticate, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      if (!req.file) return res.status(400).json({ error: 'file is required' });
      const { entity_type } = req.body;
      if (entity_type && !ENTITY_TYPES.includes(entity_type)) return res.status(400).json({ error: 'Invalid entity_type' });
      const rec = saveUpload(req, req.file, req.body);
      res.status(201).json(publicView(rec));
    } catch (e) { next(e); }
  });
});

function publicView(u) {
  return { ...u, url: `/api/uploads/${u.id}/file` };
}

// GET /api/uploads?entity_type=&entity_id=
router.get('/', wrap((req, res) => {
  const { entity_type, entity_id } = req.query;
  if (!entity_type || !PUBLIC_ENTITIES.includes(entity_type)) {
    return res.status(400).json({ error: 'Only public evidence can be listed here' });
  }
  const rows = getDb().prepare('SELECT * FROM uploads WHERE entity_type=? AND entity_id=? ORDER BY id DESC')
    .all(entity_type, entity_id);
  res.json(rows.map(publicView));
}));

// GET /api/uploads/:id/file — public evidence is open; private needs a token (header or ?token=)
router.get('/:id/file', wrap((req, res) => {
  const db = getDb();
  const u = db.prepare('SELECT * FROM uploads WHERE id=?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Not found' });
  if (!PUBLIC_ENTITIES.includes(u.entity_type)) {
    const token = (req.headers.authorization || '').replace('Bearer ', '') || req.query.token;
    const user = token ? verifyToken(token) : null;
    if (!user) return res.status(401).json({ error: 'Authentication required' });
    if (user.role === 'citizen' && user.id !== u.owner_id) return res.status(403).json({ error: 'Access denied' });
  }
  const full = path.join(UPLOAD_DIR, path.basename(u.filename));
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File missing from storage' });
  const sha = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
  res.setHeader('X-Evidence-SHA256', u.sha256);
  res.setHeader('X-Evidence-Intact', String(sha === u.sha256));
  res.type(u.mime).sendFile(full);
}));

module.exports = router;
module.exports.saveUpload = saveUpload;
module.exports.upload = upload;
