const wrap = require('../middleware/wrap');
const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/schema');
const { sign, authenticate } = require('../middleware/auth');
const { writeBlock } = require('../services/ledger');

const router = express.Router();

// POST /api/auth/register — supports citizen and contractor
router.post('/register', wrap(async (req, res) => {
  const { name, email, password, aadhaar_id, role, mla_ac_id, mp_pc_id, phone,
          company_name, contractor_type, license_no, gst_no, pan_no, experience_years, address, specialization } = req.body;

  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, password required' });

  const allowedSelfRoles = ['citizen', 'contractor'];
  const finalRole = allowedSelfRoles.includes(role) ? role : 'citizen';

  const db = getDb();
  // Citizens must give both their MLA (assembly) and MP (parliamentary) constituency
  const ac = mla_ac_id ? db.prepare("SELECT id FROM constituencies WHERE id=? AND type='AC'").get(mla_ac_id) : null;
  const pc = mp_pc_id ? db.prepare("SELECT id FROM constituencies WHERE id=? AND type='PC'").get(mp_pc_id) : null;
  if (finalRole === 'citizen' && (!ac || !pc)) return res.status(400).json({ error: 'Choose your MLA and MP constituency' });

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return res.status(409).json({ error: 'Email already registered' });

  if (aadhaar_id) {
    const dup = db.prepare('SELECT id FROM users WHERE aadhaar_id = ?').get(aadhaar_id);
    if (dup) return res.status(409).json({ error: 'Aadhaar ID already linked to another account' });
  }

  const password_hash = await bcrypt.hash(password, 10);
  const result = db.prepare(
    `INSERT INTO users (name, email, password_hash, role, aadhaar_id, mla_ac_id, mp_pc_id, phone) VALUES (?,?,?,?,?,?,?,?)`
  ).run(name, email, password_hash, finalRole, aadhaar_id || null, ac?.id || null, pc?.id || null, (phone || '').trim() || null);

  const uid = result.lastInsertRowid;

  // If contractor, create profile stub
  if (finalRole === 'contractor' && company_name) {
    db.prepare(`
      INSERT INTO contractor_profiles (user_id, company_name, contractor_type, license_no, gst_no, pan_no, experience_years, address, specialization)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).run(uid, company_name, contractor_type || 'General', license_no || '', gst_no || '', pan_no || '',
           parseInt(experience_years) || 0, address || '', specialization || '');
  }

  const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(uid);
  const token = sign(user);

  writeBlock({
    actor_id: uid, actor_email: email,
    action_type: 'USER_REGISTER', entity_type: 'user', entity_id: uid,
    payload: { name, email, role: finalRole },
  });

  res.json({ token, user: publicUser(db, user.id) });
}));

// POST /api/auth/login
router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND is_active = 1').get(email);
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

  const token = sign(user);

  writeBlock({
    actor_id: user.id, actor_email: user.email,
    action_type: 'USER_LOGIN', entity_type: 'user', entity_id: user.id,
    payload: { email },
  });

  res.json({
    token,
    user: publicUser(db, user.id),
  });
}));

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  res.json(publicUser(getDb(), req.user.id));
});

// PATCH /api/auth/me — a user changes their constituencies or phone
router.patch('/me', authenticate, wrap((req, res) => {
  const db = getDb();
  const { mla_ac_id, mp_pc_id, phone } = req.body;
  if (mla_ac_id !== undefined) {
    if (!db.prepare("SELECT id FROM constituencies WHERE id=? AND type='AC'").get(mla_ac_id)) return res.status(400).json({ error: 'Unknown MLA constituency' });
    db.prepare('UPDATE users SET mla_ac_id=? WHERE id=?').run(mla_ac_id, req.user.id);
  }
  if (mp_pc_id !== undefined) {
    if (!db.prepare("SELECT id FROM constituencies WHERE id=? AND type='PC'").get(mp_pc_id)) return res.status(400).json({ error: 'Unknown MP constituency' });
    db.prepare('UPDATE users SET mp_pc_id=? WHERE id=?').run(mp_pc_id, req.user.id);
  }
  if (phone !== undefined) db.prepare('UPDATE users SET phone=? WHERE id=?').run((phone || '').trim() || null, req.user.id);
  res.json(publicUser(db, req.user.id));
}));

function publicUser(db, id) {
  return db.prepare(
    `SELECT u.id, u.name, u.name_kn, u.email, u.role, u.aadhaar_id, u.dept_id, d.name as dept_name, u.phone,
       u.mla_ac_id, ac.name AS mla_ac_name, ac.name_kn AS mla_ac_name_kn,
       u.mp_pc_id, pc.name AS mp_pc_name, pc.name_kn AS mp_pc_name_kn,
       (SELECT r.id FROM representatives r WHERE r.user_id = u.id) AS rep_id
     FROM users u LEFT JOIN departments d ON d.id = u.dept_id
       LEFT JOIN constituencies ac ON ac.id = u.mla_ac_id LEFT JOIN constituencies pc ON pc.id = u.mp_pc_id
     WHERE u.id = ?`
  ).get(id);
}

module.exports = router;
