/**
 * Voice assistant ("Prajakeeya Sahayaka").
 *
 * The browser turns speech into text and reads the reply aloud; this route
 * works out what the person asked, in Kannada or English, and answers from
 * the app's own data (their files, grievances, MLA/MP, area projects,
 * services). It needs no outside AI service, so nothing a citizen says
 * leaves the server.
 */
const express = require('express');
const wrap = require('../middleware/wrap');
const { getDb } = require('../db/schema');
const { optionalAuth } = require('../middleware/auth');
const { resolveArea, inList } = require('../services/area');
const { istToday, addDays, weekday } = require('../db/seedV4');

const router = express.Router();

// English words must start at a word boundary ("mp" must not match "complaint"); Kannada words match anywhere
const has = (q, words) => words.some(w => (/^[a-z]/.test(w)
  ? new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(q)
  : q.includes(w)));
const INTENTS = [
  ['help', ['help', 'what can you', 'who are you', 'ಸಹಾಯ', 'ಏನು ಮಾಡಬಹುದು', 'ನೀನು ಯಾರು', 'ನೀವು ಯಾರು']],
  ['bribe', ['bribe', 'corrupt', 'whistle', 'ಲಂಚ', 'ಭ್ರಷ್ಟ']],
  ['call_rep', ['book a call', 'call my', 'talk to', 'speak to', 'meet my', 'appointment', 'ಕರೆ', 'ಮಾತನಾಡ', 'ಭೇಟಿ']],
  ['rep', ['mla', 'mp', 'representative', 'ಶಾಸಕ', 'ಸಂಸದ', 'ಜನಪ್ರತಿನಿಧಿ']],
  ['grievance_new', ['file a complaint', 'new complaint', 'raise a complaint', 'file a grievance', 'register a complaint', 'complain about', 'ದೂರು ನೀಡ', 'ದೂರು ಸಲ್ಲಿಸ', 'ಕುಂದುಕೊರತೆ ಸಲ್ಲಿಸ', 'ದೂರು ದಾಖಲಿಸ']],
  ['grievance', ['grievance', 'complaint', 'ticket', 'ಕುಂದುಕೊರತೆ', 'ದೂರು', 'ದೂರಿ']],
  ['appeal', ['appeal', 'compensation', 'delay', 'late', 'rejected', 'ಮೇಲ್ಮನವಿ', 'ಪರಿಹಾರ', 'ವಿಳಂಬ', 'ತಿರಸ್ಕ']],
  ['service', ['certificate', 'licence', 'license', 'pension', 'fee', 'documents', 'how long', 'ಪ್ರಮಾಣಪತ್ರ', 'ಪರವಾನಗಿ', 'ಪಿಂಚಣಿ', 'ಶುಲ್ಕ', 'ದಾಖಲೆ']],
  ['apply', ['apply', 'new application', 'ಅರ್ಜಿ ಸಲ್ಲಿಸ', 'ಅರ್ಜಿ ಹಾಕ']],
  ['files', ['status', 'application', 'my file', 'track', 'ಸ್ಥಿತಿ', 'ಅರ್ಜಿ', 'ಕಡತ']],
  ['promise', ['promise', 'manifesto', 'ಭರವಸೆ', 'ಆಶ್ವಾಸನೆ']],
  ['budget', ['budget', 'money', 'fund', 'spent', 'ಬಜೆಟ್', 'ಹಣ', 'ನಿಧಿ', 'ಖರ್ಚು']],
  ['projects', ['project', 'road', 'drain', 'work', 'construction', 'ಯೋಜನೆ', 'ಕಾಮಗಾರಿ', 'ರಸ್ತೆ', 'ಚರಂಡಿ']],
  ['greet', ['hello', 'hi ', 'hey', 'namaskara', 'namaste', 'ನಮಸ್ಕಾರ', 'ನಮಸ್ತೆ', 'ಹಲೋ']],
];

const STATUS_KN = {
  submitted: 'ಸಲ್ಲಿಸಲಾಗಿದೆ', under_review: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ', approved: 'ಅನುಮೋದಿಸಲಾಗಿದೆ', rejected: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
  escalated: 'ಮೇಲಧಿಕಾರಿಗೆ ಕಳುಹಿಸಲಾಗಿದೆ', closed: 'ಮುಚ್ಚಲಾಗಿದೆ', open: 'ತೆರೆದಿದೆ', in_progress: 'ಪ್ರಗತಿಯಲ್ಲಿದೆ', resolved: 'ಪರಿಹರಿಸಲಾಗಿದೆ',
  ongoing: 'ನಡೆಯುತ್ತಿದೆ', completed: 'ಪೂರ್ಣಗೊಂಡಿದೆ', delayed: 'ವಿಳಂಬವಾಗಿದೆ', planning: 'ಯೋಜನಾ ಹಂತ',
};
const status = (s, kn) => (kn ? STATUS_KN[s] || s : String(s).replace(/_/g, ' '));
const crore = n => (n >= 1e7 ? `${(n / 1e7).toFixed(1)} crore` : n >= 1e5 ? `${(n / 1e5).toFixed(1)} lakh` : `${Math.round(n)}`);
const croreKn = n => (n >= 1e7 ? `${(n / 1e7).toFixed(1)} ಕೋಟಿ` : n >= 1e5 ? `${(n / 1e5).toFixed(1)} ಲಕ್ಷ` : `${Math.round(n)}`);

// "2026-12-24 10:00" -> "Thursday, 24 December at 10:00" (or the Kannada form), easier to hear
function fmtSlot(k, kn) {
  const [d, time] = k.split(' ');
  const day = new Date(d + 'T00:00:00Z').toLocaleDateString(kn ? 'kn-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return kn ? `${day}, ${time}ಕ್ಕೆ` : `${day} at ${time}`;
}

function nextFreeSlot(db, repId) {
  const taken = new Set(db.prepare(`SELECT date||' '||start_time k FROM rep_calls WHERE rep_id=? AND status IN ('requested','confirmed')`).all(repId).map(r => r.k));
  const limit = new Date(Date.now() + 7.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const today = istToday();
  for (let i = 0; i <= 30; i++) {
    const d = addDays(today, i);
    if (db.prepare('SELECT 1 FROM rep_events WHERE rep_id=? AND date=? AND blocks_calls=1').get(repId, d)) continue;
    for (const a of db.prepare('SELECT * FROM rep_availability WHERE rep_id=? AND weekday=? ORDER BY start_time').all(repId, weekday(d))) {
      const [h, m] = a.start_time.split(':').map(Number);
      const [eh, em] = a.end_time.split(':').map(Number);
      for (let t = h * 60 + m; t + a.slot_minutes <= eh * 60 + em; t += a.slot_minutes) {
        const k = `${d} ${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
        if (k > limit && !taken.has(k)) return k;
      }
    }
  }
  return null;
}

function answer(db, user, q, kn) {
  const intent = (INTENTS.find(([, words]) => has(q, words)) || ['unknown'])[0];
  const say = (en, knText, action) => ({ intent, reply: kn ? knText : en, action: action || null });
  const signIn = say('Please sign in first, then ask me again.', 'ದಯವಿಟ್ಟು ಮೊದಲು ಸೈನ್ ಇನ್ ಮಾಡಿ, ನಂತರ ಮತ್ತೆ ಕೇಳಿ.', { path: '/login', label: kn ? 'ಸೈನ್ ಇನ್' : 'Sign in' });
  const citizen = user && user.role === 'citizen';

  switch (intent) {
    case 'greet':
      return say(`Namaskara${user ? ' ' + user.name.split(' ')[0] : ''}! Ask me about your applications, complaints, your MLA or MP, or projects in your area.`,
        `ನಮಸ್ಕಾರ${user ? ' ' + (user.name_kn || user.name).split(' ')[0] : ''}! ನಿಮ್ಮ ಅರ್ಜಿ, ದೂರು, ಶಾಸಕ ಅಥವಾ ಸಂಸದರು, ಅಥವಾ ನಿಮ್ಮ ಪ್ರದೇಶದ ಯೋಜನೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ.`);
    case 'help':
      return say('I can tell you the status of your applications and complaints, who your MLA and MP are and when you can call them, what a service costs and which documents it needs, and what projects and money your area has. I can also take you to the right page.',
        'ನಿಮ್ಮ ಅರ್ಜಿ ಮತ್ತು ದೂರುಗಳ ಸ್ಥಿತಿ, ನಿಮ್ಮ ಶಾಸಕ ಮತ್ತು ಸಂಸದರು ಯಾರು ಮತ್ತು ಅವರಿಗೆ ಯಾವಾಗ ಕರೆ ಮಾಡಬಹುದು, ಸೇವೆಯ ಶುಲ್ಕ ಮತ್ತು ಬೇಕಾದ ದಾಖಲೆಗಳು, ಮತ್ತು ನಿಮ್ಮ ಪ್ರದೇಶದ ಯೋಜನೆ ಮತ್ತು ಹಣದ ಬಗ್ಗೆ ಹೇಳಬಲ್ಲೆ. ಸರಿಯಾದ ಪುಟಕ್ಕೂ ಕರೆದೊಯ್ಯುತ್ತೇನೆ.');
    case 'files': {
      if (!citizen) return user ? say('Your file queue is on the Files page.', 'ನಿಮ್ಮ ಕಡತಗಳು ಕಡತಗಳ ಪುಟದಲ್ಲಿವೆ.', { path: '/files', label: kn ? 'ಕಡತಗಳು' : 'Files' }) : signIn;
      const files = db.prepare('SELECT id, title, status FROM files WHERE citizen_id=? ORDER BY id DESC LIMIT 3').all(user.id);
      if (!files.length) return say('You have no applications yet. Say "apply" to start one.', 'ನಿಮ್ಮ ಯಾವುದೇ ಅರ್ಜಿ ಇಲ್ಲ. ಹೊಸದು ಸಲ್ಲಿಸಲು "ಅರ್ಜಿ ಸಲ್ಲಿಸು" ಎನ್ನಿ.', { path: '/submit', label: kn ? 'ಅರ್ಜಿ ಸಲ್ಲಿಸಿ' : 'Apply' });
      return say(`Your latest applications: ${files.map(f => `${f.title}, ${status(f.status)}`).join('; ')}.`,
        `ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಅರ್ಜಿಗಳು: ${files.map(f => `${f.title}, ${status(f.status, true)}`).join('; ')}.`,
        { path: '/files', label: kn ? 'ನನ್ನ ಅರ್ಜಿಗಳು' : 'My applications' });
    }
    case 'grievance': {
      if (!citizen) return user ? say('Complaints are on the Grievances page.', 'ದೂರುಗಳು ಕುಂದುಕೊರತೆ ಪುಟದಲ್ಲಿವೆ.', { path: '/grievances', label: kn ? 'ಕುಂದುಕೊರತೆಗಳು' : 'Grievances' }) : signIn;
      const g = db.prepare('SELECT ticket_id, subject, status FROM grievances WHERE citizen_id=? ORDER BY id DESC LIMIT 3').all(user.id);
      if (!g.length) return say('You have not filed any complaint. I can open the complaint form.', 'ನೀವು ಯಾವುದೇ ದೂರು ನೀಡಿಲ್ಲ. ದೂರು ಫಾರ್ಮ್ ತೆರೆಯುತ್ತೇನೆ.', { path: '/grievances', label: kn ? 'ದೂರು ನೀಡಿ' : 'File a complaint' });
      return say(`Your complaints: ${g.map(x => `${x.subject}, ${status(x.status)}`).join('; ')}.`,
        `ನಿಮ್ಮ ದೂರುಗಳು: ${g.map(x => `${x.subject}, ${status(x.status, true)}`).join('; ')}.`,
        { path: '/grievances', label: kn ? 'ನನ್ನ ದೂರುಗಳು' : 'My complaints' });
    }
    case 'grievance_new':
      return say('Opening the complaint form. Describe the problem, the place, and since when.', 'ದೂರು ಫಾರ್ಮ್ ತೆರೆಯುತ್ತಿದ್ದೇನೆ. ಸಮಸ್ಯೆ, ಸ್ಥಳ ಮತ್ತು ಯಾವಾಗಿನಿಂದ ಎಂದು ತಿಳಿಸಿ.',
        { path: '/grievances', label: kn ? 'ದೂರು ನೀಡಿ' : 'File a complaint', go: true });
    case 'rep':
    case 'call_rep': {
      if (!user || !user.mla_ac_id) {
        return say('Every MLA and MP has a one-month calendar. Sign in as a citizen to book a call with yours.',
          'ಪ್ರತಿ ಶಾಸಕ ಮತ್ತು ಸಂಸದರಿಗೆ ಒಂದು ತಿಂಗಳ ಕ್ಯಾಲೆಂಡರ್ ಇದೆ. ನಿಮ್ಮವರೊಂದಿಗೆ ಕರೆ ಕಾಯ್ದಿರಿಸಲು ನಾಗರಿಕರಾಗಿ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
          { path: '/representatives', label: kn ? 'ಕ್ಯಾಲೆಂಡರ್' : 'Calendars' });
      }
      const wantMp = has(q, ['mp', 'ಸಂಸದ', 'lok sabha', 'ಲೋಕಸಭ']) && !has(q, ['mla', 'ಶಾಸಕ']);
      const rep = db.prepare('SELECT * FROM representatives WHERE constituency_id=?').get(wantMp ? user.mp_pc_id : user.mla_ac_id);
      const other = db.prepare('SELECT * FROM representatives WHERE constituency_id=?').get(wantMp ? user.mla_ac_id : user.mp_pc_id);
      if (!rep) return say('I could not find your representative.', 'ನಿಮ್ಮ ಜನಪ್ರತಿನಿಧಿ ಸಿಗಲಿಲ್ಲ.');
      const slot = nextFreeSlot(db, rep.id);
      const action = { path: `/representatives?rep=${rep.id}`, label: kn ? 'ಕರೆ ಕಾಯ್ದಿರಿಸಿ' : 'Book a call', go: intent === 'call_rep' };
      const en = `Your ${rep.office} is ${rep.name}, ${rep.constituency}.${slot ? ` The next free call slot is ${fmtSlot(slot)}.` : ' There are no free call slots this month.'}${intent === 'rep' && other ? ` Your ${other.office} is ${other.name}.` : ''}`;
      const knT = `ನಿಮ್ಮ ${rep.office === 'MP' ? 'ಸಂಸದರು' : 'ಶಾಸಕರು'} ${rep.name_kn || rep.name}, ${rep.constituency_kn || rep.constituency}.${slot ? ` ಮುಂದಿನ ಖಾಲಿ ಕರೆ ಸಮಯ ${fmtSlot(slot, true)}.` : ' ಈ ತಿಂಗಳು ಖಾಲಿ ಕರೆ ಸಮಯವಿಲ್ಲ.'}${intent === 'rep' && other ? ` ನಿಮ್ಮ ${other.office === 'MP' ? 'ಸಂಸದರು' : 'ಶಾಸಕರು'} ${other.name_kn || other.name}.` : ''}`;
      return say(en, knT, action);
    }
    case 'service': {
      const services = db.prepare('SELECT * FROM services').all();
      // Score each service by the specific words it shares with the question (not "certificate", "documents" ...)
      const GENERIC = ['certificate', 'documents', 'document', 'need', 'what', 'which', 'how', 'long', 'does', 'take', 'for', 'the', 'fee', 'apply', 'ಪ್ರಮಾಣಪತ್ರ', 'ದಾಖಲೆ', 'ಬೇಕು', 'ಯಾವ', 'ಶುಲ್ಕ'];
      const words = q.split(/[\s,.?!]+/).filter(w => w.length > 2 && !GENERIC.includes(w));
      const score = x => words.filter(w => x.name.toLowerCase().split(/[\s/()-]+/).some(n => n.startsWith(w) || w.startsWith(n) && n.length > 3)
        || (x.name_kn || '').split(/\s+/).some(n => n.length > 1 && w.startsWith(n))).length;
      const best = services.map(x => [x, score(x)]).sort((a, b) => b[1] - a[1])[0];
      const s = best && best[1] > 0 ? best[0] : null;
      if (!s) return say('The Citizen Charter lists every service with its time limit, fee and documents. Tell me the service name, for example income certificate.',
        'ನಾಗರಿಕ ಸನ್ನದಿನಲ್ಲಿ ಪ್ರತಿ ಸೇವೆಯ ಸಮಯಮಿತಿ, ಶುಲ್ಕ ಮತ್ತು ದಾಖಲೆಗಳಿವೆ. ಸೇವೆಯ ಹೆಸರು ಹೇಳಿ, ಉದಾಹರಣೆಗೆ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ.',
        { path: '/charter', label: kn ? 'ನಾಗರಿಕ ಸನ್ನದು' : 'Citizen Charter' });
      const days = Math.ceil(s.sla_hours / 24);
      const docs = JSON.parse(s.documents_json || '[]'); const docsKn = JSON.parse(s.documents_kn_json || '[]');
      return say(`${s.name}: ready within ${days} days, fee ${s.fee ? s.fee + ' rupees' : 'nothing'}. Documents: ${docs.join(', ') || 'none'}.`,
        `${s.name_kn}: ${days} ದಿನಗಳೊಳಗೆ, ಶುಲ್ಕ ${s.fee ? s.fee + ' ರೂಪಾಯಿ' : 'ಇಲ್ಲ'}. ದಾಖಲೆಗಳು: ${(docsKn.length ? docsKn : docs).join(', ') || 'ಇಲ್ಲ'}.`,
        { path: `/submit?service=${s.id}`, label: kn ? 'ಅರ್ಜಿ ಸಲ್ಲಿಸಿ' : 'Apply now' });
    }
    case 'apply':
      return say('Opening the application form. Pick the service from the Citizen Charter list.', 'ಅರ್ಜಿ ಫಾರ್ಮ್ ತೆರೆಯುತ್ತಿದ್ದೇನೆ. ನಾಗರಿಕ ಸನ್ನದಿನ ಪಟ್ಟಿಯಿಂದ ಸೇವೆ ಆಯ್ಕೆಮಾಡಿ.',
        { path: citizen ? '/submit' : '/login', label: kn ? 'ಅರ್ಜಿ ಸಲ್ಲಿಸಿ' : 'Apply', go: citizen });
    case 'appeal':
      return say('If a file is rejected you can appeal to a different officer. If it misses its time limit, you get delay compensation automatically. Both are on the Appeals and Compensation page.',
        'ಕಡತ ತಿರಸ್ಕೃತವಾದರೆ ಬೇರೆ ಅಧಿಕಾರಿಗೆ ಮೇಲ್ಮನವಿ ಸಲ್ಲಿಸಬಹುದು. ಸಮಯಮಿತಿ ಮೀರಿದರೆ ವಿಳಂಬ ಪರಿಹಾರ ತಾನಾಗಿಯೇ ಸಿಗುತ್ತದೆ. ಎರಡೂ ಮೇಲ್ಮನವಿ ಮತ್ತು ಪರಿಹಾರ ಪುಟದಲ್ಲಿವೆ.',
        { path: '/accountability', label: kn ? 'ಮೇಲ್ಮನವಿ ಮತ್ತು ಪರಿಹಾರ' : 'Appeals & compensation' });
    case 'bribe':
      return say('You can report a bribe demand anonymously. You get a secret code to follow the case, and your name is never stored.',
        'ಲಂಚದ ಬೇಡಿಕೆಯನ್ನು ಅನಾಮಧೇಯವಾಗಿ ವರದಿ ಮಾಡಬಹುದು. ಪ್ರಕರಣ ಗಮನಿಸಲು ರಹಸ್ಯ ಸಂಕೇತ ಸಿಗುತ್ತದೆ, ನಿಮ್ಮ ಹೆಸರು ಉಳಿಸಲಾಗುವುದಿಲ್ಲ.',
        { path: '/whistleblower', label: kn ? 'ಭ್ರಷ್ಟಾಚಾರ ವರದಿ' : 'Report corruption' });
    case 'promise':
      return say('The Promise Tracker shows what your MLA and MP promised and the real projects behind each promise.',
        'ನಿಮ್ಮ ಶಾಸಕ ಮತ್ತು ಸಂಸದರು ನೀಡಿದ ಭರವಸೆಗಳು ಮತ್ತು ಅವುಗಳ ಹಿಂದಿನ ನಿಜವಾದ ಯೋಜನೆಗಳು ಭರವಸೆ ಪರಿಶೀಲಕದಲ್ಲಿವೆ.',
        { path: '/promises', label: kn ? 'ಭರವಸೆ ಪರಿಶೀಲಕ' : 'Promise Tracker' });
    case 'projects':
    case 'budget': {
      const area = user?.mla_ac_id ? resolveArea(db, { ac: user.mla_ac_id }) : null;
      const f = area ? inList('ward', area.wards) : { sql: '', params: [] };
      const p = db.prepare(`SELECT COUNT(*) n, SUM(budget) b, SUM(actual_cost) s, SUM(CASE WHEN status='delayed' THEN 1 ELSE 0 END) d
        FROM projects WHERE is_public=1${f.sql}`).get(...f.params);
      const where = area ? area.constituency.name : 'Karnataka';
      const whereKn = area ? (area.constituency.name_kn || area.constituency.name) : 'ಕರ್ನಾಟಕ';
      return say(`${where} has ${p.n} public projects worth ${crore(p.b || 0)} rupees. ${crore(p.s || 0)} has been spent${p.d ? `, and ${p.d} are delayed` : ''}.`,
        `${whereKn}ದಲ್ಲಿ ${croreKn(p.b || 0)} ರೂಪಾಯಿ ಮೌಲ್ಯದ ${p.n} ಸಾರ್ವಜನಿಕ ಯೋಜನೆಗಳಿವೆ. ${croreKn(p.s || 0)} ಖರ್ಚಾಗಿದೆ${p.d ? `, ${p.d} ವಿಳಂಬವಾಗಿವೆ` : ''}.`,
        { path: intent === 'budget' ? '/budget' : '/projects', label: kn ? (intent === 'budget' ? 'ಬಜೆಟ್' : 'ಯೋಜನೆಗಳು') : (intent === 'budget' ? 'Budget Tracker' : 'Projects') });
    }
    default:
      return say("Sorry, I didn't get that. You can ask: what is the status of my application, who is my MLA, book a call with my MP, or what documents do I need for an income certificate.",
        'ಕ್ಷಮಿಸಿ, ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೀಗೆ ಕೇಳಬಹುದು: ನನ್ನ ಅರ್ಜಿಯ ಸ್ಥಿತಿ ಏನು, ನನ್ನ ಶಾಸಕರು ಯಾರು, ಸಂಸದರಿಗೆ ಕರೆ ಕಾಯ್ದಿರಿಸು, ಆದಾಯ ಪ್ರಮಾಣಪತ್ರಕ್ಕೆ ಯಾವ ದಾಖಲೆ ಬೇಕು.');
  }
}

// POST /api/assistant  { text, lang: 'kn'|'en' }
router.post('/', optionalAuth, wrap((req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: 'Say or type a question' });
  // Answer in Kannada when the question is in Kannada script, otherwise in the chosen app language
  const kn = /[ಀ-೿]/.test(text) || (req.body.lang === 'kn' && !/[a-z]{3,}/i.test(text));
  const db = getDb();
  const user = req.user ? db.prepare('SELECT id, name, name_kn, role, mla_ac_id, mp_pc_id FROM users WHERE id=?').get(req.user.id) : null;
  const out = answer(db, user, ' ' + text.toLowerCase() + ' ', kn);
  res.json({ ...out, lang: kn ? 'kn' : 'en' });
}));

// POST /api/assistant/tts  { text, lang } -> MP3
// The server makes the spoken reply so it sounds the same on every phone and PC, whatever voices the device has.
// Default: Microsoft's neural voices (Kannada: Sapna, English: Neerja) through the Edge "Read Aloud" service — no key needed.
// That service is unofficial, so if GOOGLE_TTS_API_KEY is set, Google Cloud Text-to-Speech is used instead.
// If both fail, the app falls back to the browser's own voice.
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const EDGE_VOICES = { 'kn-IN': process.env.TTS_VOICE_KN || 'kn-IN-SapnaNeural', 'en-IN': process.env.TTS_VOICE_EN || 'en-IN-NeerjaNeural' };
const ttsCache = new Map();

async function edgeTts(text, lang) {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(EDGE_VOICES[lang], OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate: 0.95 });
    const chunks = [];
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 15000);
      audioStream.on('data', c => chunks.push(c));
      audioStream.on('end', () => { clearTimeout(timer); resolve(); });
      audioStream.on('close', () => { clearTimeout(timer); resolve(); });
      audioStream.on('error', e => { clearTimeout(timer); reject(e); });
    });
    const buf = Buffer.concat(chunks);
    if (!buf.length) throw new Error('empty audio');
    return buf;
  } finally { try { tts.close(); } catch { /* */ } }
}

async function googleTts(text, lang, key) {
  const r = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: { text }, voice: { languageCode: lang, ssmlGender: 'FEMALE' }, audioConfig: { audioEncoding: 'MP3', speakingRate: 0.95 } }),
  });
  if (!r.ok) throw new Error(`google ${r.status}`);
  return Buffer.from((await r.json()).audioContent, 'base64');
}

router.post('/tts', wrap(async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 600);
  const lang = req.body.lang === 'kn' ? 'kn-IN' : 'en-IN';
  if (!text) return res.status(400).json({ error: 'Nothing to say' });
  const ck = lang + '|' + text;
  let audio = ttsCache.get(ck);
  if (!audio) {
    const key = process.env.GOOGLE_TTS_API_KEY;
    try {
      audio = key ? await googleTts(text, lang, key) : await edgeTts(text, lang);
    } catch (e) {
      console.error('[TTS]', e.message);
      try { audio = key ? await edgeTts(text, lang) : null; } catch { audio = null; }
      if (!audio) return res.status(502).json({ error: 'Voice service failed' });
    }
    if (ttsCache.size > 300) ttsCache.delete(ttsCache.keys().next().value);
    ttsCache.set(ck, audio);
  }
  res.set('Content-Type', 'audio/mpeg').set('Cache-Control', 'private, max-age=86400').send(audio);
}));

module.exports = router;
