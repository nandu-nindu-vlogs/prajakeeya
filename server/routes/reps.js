/**
 * MLA / MP constituencies, public one-month calendars and citizen call booking.
 *
 * Citizens can book a call only with their own MLA or MP, only in the
 * representative's published call hours, and only about a serious issue
 * (a fixed category and a real description). Bookings, confirmations and
 * outcomes are written to the ledger, so a representative cannot quietly
 * ignore requests.
 */
const express = require('express');
const crypto = require('crypto');
const wrap = require('../middleware/wrap');
const { getDb } = require('../db/schema');
const { authenticate, authorize, optionalAuth } = require('../middleware/auth');
const { writeBlock } = require('../services/ledger');
const { notify } = require('../services/notify');
const { resolveArea } = require('../services/area');
const { istToday, addDays, weekday } = require('../db/seedV4');

const router = express.Router();
const WINDOW_DAYS = 30;
const LEAD_HOURS = 2;
const ACTIVE = ['requested', 'confirmed'];
const CATEGORIES = [
  ['Public safety', 'ಸಾರ್ವಜನಿಕ ಸುರಕ್ಷತೆ'],
  ['Water supply / sanitation', 'ನೀರು ಪೂರೈಕೆ / ನೈರ್ಮಲ್ಯ'],
  ['Corruption or bribery', 'ಭ್ರಷ್ಟಾಚಾರ ಅಥವಾ ಲಂಚ'],
  ['Health emergency', 'ಆರೋಗ್ಯ ತುರ್ತು'],
  ['Roads and infrastructure', 'ರಸ್ತೆ ಮತ್ತು ಮೂಲಸೌಕರ್ಯ'],
  ['Land or housing', 'ಭೂಮಿ ಅಥವಾ ವಸತಿ'],
  ['Welfare scheme denied', 'ಕಲ್ಯಾಣ ಯೋಜನೆ ನಿರಾಕರಣೆ'],
  ['Other serious issue', 'ಇತರ ಗಂಭೀರ ಸಮಸ್ಯೆ'],
];

const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toTime = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// "YYYY-MM-DDTHH:MM" in India time, LEAD_HOURS from now: slots before this cannot be booked
const earliestBookable = () => new Date(Date.now() + (5.5 + LEAD_HOURS) * 3600e3).toISOString().slice(0, 16);

const repSelect = `SELECT r.*, c.type AS constituency_type, c.parent_id AS constituency_parent_id
  FROM representatives r LEFT JOIN constituencies c ON c.id=r.constituency_id`;

function slotsFor(db, rep, date) {
  const events = db.prepare('SELECT * FROM rep_events WHERE rep_id=? AND date=? ORDER BY start_time').all(rep.id, date);
  if (events.some(e => e.blocks_calls)) return { events, slots: [] };
  const booked = new Set(db.prepare(`SELECT start_time FROM rep_calls WHERE rep_id=? AND date=? AND status IN ('requested','confirmed')`)
    .all(rep.id, date).map(r => r.start_time));
  const limit = earliestBookable();
  const slots = [];
  for (const a of db.prepare('SELECT * FROM rep_availability WHERE rep_id=? AND weekday=? ORDER BY start_time').all(rep.id, weekday(date))) {
    for (let m = toMin(a.start_time); m + a.slot_minutes <= toMin(a.end_time); m += a.slot_minutes) {
      const start = toTime(m);
      slots.push({
        start, end: toTime(m + a.slot_minutes),
        status: booked.has(start) ? 'booked' : `${date}T${start}` < limit ? 'past' : 'open',
      });
    }
  }
  return { events, slots };
}

/** May this citizen book with this representative? Only their own MLA or MP. */
function isOwnRep(user, rep) {
  return !!user && user.role === 'citizen' && !!rep.constituency_id &&
    (rep.constituency_id === user.mla_ac_id || rep.constituency_id === user.mp_pc_id);
}
const loadUser = (db, id) => db.prepare('SELECT id, role, mla_ac_id, mp_pc_id, phone FROM users WHERE id=?').get(id);

// ── Constituencies and representatives ──────────────────────────────────────
router.get('/constituencies', wrap((req, res) => {
  const db = getDb();
  const all = db.prepare('SELECT * FROM constituencies ORDER BY name').all();
  res.json({ assembly: all.filter(c => c.type === 'AC'), parliamentary: all.filter(c => c.type === 'PC') });
}));

router.get('/categories', (req, res) => res.json(CATEGORIES.map(([name, name_kn]) => ({ name, name_kn }))));

router.get('/', wrap((req, res) => {
  const db = getDb();
  const area = resolveArea(db, req.query);
  let reps = db.prepare(`${repSelect} ORDER BY CASE r.office WHEN 'MLA' THEN 0 ELSE 1 END, r.constituency`).all();
  if (area) reps = reps.filter(r => area.repConstituencies.includes(r.constituency_id));
  const stats = db.prepare(`SELECT rep_id, COUNT(*) total,
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,
      SUM(CASE WHEN status='declined' THEN 1 ELSE 0 END) declined,
      SUM(CASE WHEN status='requested' THEN 1 ELSE 0 END) pending
    FROM rep_calls GROUP BY rep_id`).all();
  const byRep = Object.fromEntries(stats.map(s => [s.rep_id, s]));
  res.json(reps.map(r => ({ ...r, user_id: undefined, has_account: !!r.user_id,
    calls: byRep[r.id] || { total: 0, completed: 0, declined: 0, pending: 0 } })));
}));

// ── Calls: citizen side ─────────────────────────────────────────────────────
router.get('/calls/mine', authenticate, authorize('citizen'), wrap((req, res) => {
  const db = getDb();
  res.json(db.prepare(`SELECT k.*, r.name AS rep_name, r.name_kn AS rep_name_kn, r.office, r.constituency, r.constituency_kn
    FROM rep_calls k JOIN representatives r ON r.id=k.rep_id WHERE k.citizen_id=? ORDER BY k.date DESC, k.start_time DESC`).all(req.user.id));
}));

router.post('/calls/:id/cancel', authenticate, authorize('citizen'), wrap((req, res) => {
  const db = getDb();
  const k = db.prepare('SELECT * FROM rep_calls WHERE id=? AND citizen_id=?').get(req.params.id, req.user.id);
  if (!k) return res.status(404).json({ error: 'Not found' });
  if (!ACTIVE.includes(k.status)) return res.status(400).json({ error: 'This call can no longer be cancelled' });
  db.prepare("UPDATE rep_calls SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE id=?").run(k.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'REP_CALL_CANCELLED', entity_type: 'rep_call', entity_id: k.id, payload: { rep_id: k.rep_id } });
  res.json({ ok: true });
}));

// ── Calls: representative side ──────────────────────────────────────────────
function myRep(db, user) {
  if (user.role !== 'representative') return null;
  return db.prepare(`${repSelect} WHERE r.user_id=?`).get(user.id);
}

router.get('/calls/inbox', authenticate, authorize('representative', 'admin'), wrap((req, res) => {
  const db = getDb();
  const rep = myRep(db, req.user);
  if (req.user.role === 'representative' && !rep) return res.status(403).json({ error: 'This account is not linked to a representative' });
  const rows = db.prepare(`SELECT k.*, u.name AS citizen_name, u.name_kn AS citizen_name_kn, u.email AS citizen_email,
      r.name AS rep_name, r.name_kn AS rep_name_kn, r.office, r.constituency, r.constituency_kn
    FROM rep_calls k JOIN users u ON u.id=k.citizen_id JOIN representatives r ON r.id=k.rep_id
    ${rep ? 'WHERE k.rep_id=?' : ''}
    ORDER BY CASE k.status WHEN 'requested' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, k.date, k.start_time`).all(...(rep ? [rep.id] : []));
  res.json({ rep: rep || null, calls: rows });
}));

function loadCallForRep(db, req, res) {
  const k = db.prepare('SELECT * FROM rep_calls WHERE id=?').get(req.params.id);
  if (!k) { res.status(404).json({ error: 'Not found' }); return null; }
  if (req.user.role === 'representative') {
    const rep = myRep(db, req.user);
    if (!rep || rep.id !== k.rep_id) { res.status(403).json({ error: 'This call is for another representative' }); return null; }
  }
  return k;
}

router.post('/calls/:id/confirm', authenticate, authorize('representative', 'admin'), wrap((req, res) => {
  const db = getDb();
  const k = loadCallForRep(db, req, res); if (!k) return;
  if (k.status !== 'requested') return res.status(400).json({ error: 'Only new requests can be confirmed' });
  const link = k.mode === 'video' ? `https://meet.jit.si/prajakeeya-${crypto.randomBytes(6).toString('hex')}` : null;
  const note = (req.body.note || '').trim() || null;
  db.prepare("UPDATE rep_calls SET status='confirmed', call_link=?, rep_note=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(link, note, k.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'REP_CALL_CONFIRMED', entity_type: 'rep_call', entity_id: k.id, payload: { rep_id: k.rep_id, date: k.date, start: k.start_time } });
  notify(k.citizen_id, `Your call on ${k.date} at ${k.start_time} is confirmed.${link ? ' Join: ' + link : ' You will be called on your phone.'}`,
    `${k.date} ರಂದು ${k.start_time}ಕ್ಕೆ ನಿಮ್ಮ ಕರೆ ದೃಢೀಕರಿಸಲಾಗಿದೆ.${link ? ' ಸೇರಿ: ' + link : ' ನಿಮ್ಮ ಫೋನ್‌ಗೆ ಕರೆ ಬರುತ್ತದೆ.'}`);
  res.json({ ok: true, call_link: link });
}));

router.post('/calls/:id/decline', authenticate, authorize('representative', 'admin'), wrap((req, res) => {
  const db = getDb();
  const k = loadCallForRep(db, req, res); if (!k) return;
  if (!ACTIVE.includes(k.status)) return res.status(400).json({ error: 'This call can no longer be declined' });
  const reason = (req.body.reason || '').trim();
  if (reason.length < 10) return res.status(400).json({ error: 'Give the citizen a reason (at least 10 characters)' });
  db.prepare("UPDATE rep_calls SET status='declined', rep_note=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(reason, k.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'REP_CALL_DECLINED', entity_type: 'rep_call', entity_id: k.id, payload: { rep_id: k.rep_id, reason } });
  notify(k.citizen_id, `Your call request for ${k.date} was declined: ${reason}`, `${k.date} ರ ನಿಮ್ಮ ಕರೆ ವಿನಂತಿ ತಿರಸ್ಕೃತವಾಗಿದೆ: ${reason}`);
  res.json({ ok: true });
}));

router.post('/calls/:id/complete', authenticate, authorize('representative', 'admin'), wrap((req, res) => {
  const db = getDb();
  const k = loadCallForRep(db, req, res); if (!k) return;
  if (k.status !== 'confirmed') return res.status(400).json({ error: 'Only confirmed calls can be marked done' });
  const outcome = (req.body.outcome || '').trim();
  if (outcome.length < 10) return res.status(400).json({ error: 'Write what was agreed on the call (at least 10 characters)' });
  db.prepare("UPDATE rep_calls SET status='completed', outcome=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(outcome, k.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'REP_CALL_COMPLETED', entity_type: 'rep_call', entity_id: k.id, payload: { rep_id: k.rep_id, outcome } });
  notify(k.citizen_id, `Call summary from your representative: ${outcome}`, `ನಿಮ್ಮ ಪ್ರತಿನಿಧಿಯ ಕರೆ ಸಾರಾಂಶ: ${outcome}`);
  res.json({ ok: true });
}));

router.post('/:id/events', authenticate, authorize('representative', 'admin'), wrap((req, res) => {
  const db = getDb();
  const rep = db.prepare(`${repSelect} WHERE r.id=?`).get(req.params.id);
  if (!rep) return res.status(404).json({ error: 'Not found' });
  if (req.user.role === 'representative' && rep.user_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own calendar' });
  const { date, start_time, end_time, title, kind, location, blocks_calls } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !(title || '').trim()) return res.status(400).json({ error: 'Date and title are required' });
  const id = db.prepare('INSERT INTO rep_events (rep_id, date, start_time, end_time, title, kind, location, blocks_calls) VALUES (?,?,?,?,?,?,?,?)')
    .run(rep.id, date, start_time || null, end_time || null, title.trim(), kind || 'meeting', location || null, blocks_calls ? 1 : 0).lastInsertRowid;
  res.json({ id });
}));

router.delete('/events/:id', authenticate, authorize('representative', 'admin'), wrap((req, res) => {
  const db = getDb();
  const e = db.prepare('SELECT e.*, r.user_id FROM rep_events e JOIN representatives r ON r.id=e.rep_id WHERE e.id=?').get(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  if (req.user.role === 'representative' && e.user_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own calendar' });
  db.prepare('DELETE FROM rep_events WHERE id=?').run(e.id);
  res.json({ ok: true });
}));

// ── One-month public calendar ───────────────────────────────────────────────
router.get('/:id/calendar', optionalAuth, wrap((req, res) => {
  const db = getDb();
  const rep = db.prepare(`${repSelect} WHERE r.id=?`).get(req.params.id);
  if (!rep) return res.status(404).json({ error: 'Not found' });
  const today = istToday();
  const days = [];
  for (let i = 0; i <= WINDOW_DAYS; i++) {
    const date = addDays(today, i);
    days.push({ date, weekday: weekday(date), ...slotsFor(db, rep, date) });
  }
  const hours = db.prepare('SELECT weekday, start_time, end_time, slot_minutes FROM rep_availability WHERE rep_id=? ORDER BY weekday, start_time').all(rep.id);
  const user = req.user ? loadUser(db, req.user.id) : null;
  const canEdit = !!req.user && (req.user.role === 'admin' || (req.user.role === 'representative' && rep.user_id === req.user.id));
  res.json({ rep: { ...rep, user_id: undefined }, today, days, hours, can_book: isOwnRep(user, rep), can_edit: canEdit });
}));

router.post('/:id/calls', authenticate, authorize('citizen'), wrap((req, res) => {
  const db = getDb();
  const rep = db.prepare(`${repSelect} WHERE r.id=?`).get(req.params.id);
  if (!rep) return res.status(404).json({ error: 'Not found' });
  const user = loadUser(db, req.user.id);
  if (!isOwnRep(user, rep)) return res.status(403).json({ error: 'You can book calls only with your own MLA or MP' });

  const { date, start_time, mode, category, subject, description, phone } = req.body;
  if (!CATEGORIES.some(([c]) => c === category)) return res.status(400).json({ error: 'Choose the kind of issue' });
  if ((subject || '').trim().length < 5) return res.status(400).json({ error: 'Add a short subject' });
  if ((description || '').trim().length < 30) return res.status(400).json({ error: 'Describe the issue in at least 30 characters' });
  const callMode = mode === 'video' ? 'video' : 'phone';
  const callPhone = (phone || user.phone || '').trim();
  if (callMode === 'phone' && !/^[0-9 +-]{10,15}$/.test(callPhone)) return res.status(400).json({ error: 'Enter a phone number for the call' });

  const today = istToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date < today || date > addDays(today, WINDOW_DAYS))
    return res.status(400).json({ error: 'Pick a date within the next month' });
  const slot = slotsFor(db, rep, date).slots.find(s => s.start === start_time);
  if (!slot) return res.status(400).json({ error: 'That time is not in the call hours' });
  if (slot.status !== 'open') return res.status(409).json({ error: 'That time is no longer free' });
  if (db.prepare(`SELECT id FROM rep_calls WHERE rep_id=? AND citizen_id=? AND status IN ('requested','confirmed')`).get(rep.id, user.id))
    return res.status(409).json({ error: 'You already have an open call with this representative' });

  const id = db.prepare(`INSERT INTO rep_calls (rep_id, citizen_id, date, start_time, end_time, mode, category, subject, description, phone)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(rep.id, user.id, date, slot.start, slot.end, callMode, category, subject.trim(), description.trim(), callPhone || null).lastInsertRowid;
  if (callPhone && !user.phone) db.prepare('UPDATE users SET phone=? WHERE id=?').run(callPhone, user.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'REP_CALL_REQUESTED', entity_type: 'rep_call', entity_id: id,
    payload: { rep_id: rep.id, date, start: slot.start, category } });
  if (rep.user_id) notify(rep.user_id, `New call request for ${date} ${slot.start}: ${subject.trim()}`, `${date} ${slot.start} ಕ್ಕೆ ಹೊಸ ಕರೆ ವಿನಂತಿ: ${subject.trim()}`, 'app');
  res.json({ id, status: 'requested' });
}));

module.exports = router;
