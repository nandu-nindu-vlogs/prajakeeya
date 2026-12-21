/**
 * v4 demo data: constituencies, ward mapping, representatives for each
 * constituency, their call hours, a month of calendar events, and sample calls.
 * All representatives are fictional.
 */
const bcrypt = require('bcryptjs');

const PCS = [
  ['Bengaluru South', 'ಬೆಂಗಳೂರು ದಕ್ಷಿಣ'], ['Bengaluru North', 'ಬೆಂಗಳೂರು ಉತ್ತರ'], ['Bengaluru Central', 'ಬೆಂಗಳೂರು ಕೇಂದ್ರ'],
  ['Bengaluru Rural', 'ಬೆಂಗಳೂರು ಗ್ರಾಮಾಂತರ'], ['Chikkaballapur', 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ'], ['Kolar', 'ಕೋಲಾರ'], ['Tumakuru', 'ತುಮಕೂರು'],
];
// [AC, AC Kannada, PC, wards]
const ACS = [
  ['Jayanagar', 'ಜಯನಗರ', 'Bengaluru South', ['Jayanagar']],
  ['BTM Layout', 'ಬಿಟಿಎಂ ಲೇಔಟ್', 'Bengaluru South', []],
  ['Basavanagudi', 'ಬಸವನಗುಡಿ', 'Bengaluru South', []],
  ['Bommanahalli', 'ಬೊಮ್ಮನಹಳ್ಳಿ', 'Bengaluru South', ['Electronic City']],
  ['Hebbal', 'ಹೆಬ್ಬಾಳ', 'Bengaluru North', ['Hebbal']],
  ['Malleshwaram', 'ಮಲ್ಲೇಶ್ವರಂ', 'Bengaluru North', []],
  ['Shivajinagar', 'ಶಿವಾಜಿನಗರ', 'Bengaluru Central', []],
  ['Rajarajeshwari Nagar', 'ರಾಜರಾಜೇಶ್ವರಿ ನಗರ', 'Bengaluru Rural', ['Kengeri']],
  ['Kanakapura', 'ಕನಕಪುರ', 'Bengaluru Rural', []],
  ['Yelahanka', 'ಯಲಹಂಕ', 'Chikkaballapur', ['Yelahanka']],
  ['Kolar', 'ಕೋಲಾರ', 'Kolar', ['Kolar Town']],
  ['Tumakuru Rural', 'ತುಮಕೂರು ಗ್ರಾಮಾಂತರ', 'Tumakuru', ['Tumkur Rural']],
];
// Fictional representatives for constituencies that have none yet
const REPS = {
  'AC:BTM Layout': ['Sri Anil Gowda (demo)', 'ಶ್ರೀ ಅನಿಲ್ ಗೌಡ (ಮಾದರಿ)'],
  'AC:Basavanagudi': ['Smt. Kavya Murthy (demo)', 'ಶ್ರೀಮತಿ ಕಾವ್ಯ ಮೂರ್ತಿ (ಮಾದರಿ)'],
  'AC:Bommanahalli': ['Sri Prakash Reddy (demo)', 'ಶ್ರೀ ಪ್ರಕಾಶ್ ರೆಡ್ಡಿ (ಮಾದರಿ)'],
  'AC:Hebbal': ['Smt. Farida Begum (demo)', 'ಶ್ರೀಮತಿ ಫರೀದಾ ಬೇಗಂ (ಮಾದರಿ)'],
  'AC:Malleshwaram': ['Sri Venkatesh Iyer (demo)', 'ಶ್ರೀ ವೆಂಕಟೇಶ್ ಅಯ್ಯರ್ (ಮಾದರಿ)'],
  'AC:Shivajinagar': ['Sri Joseph Dsouza (demo)', 'ಶ್ರೀ ಜೋಸೆಫ್ ಡಿಸೋಜಾ (ಮಾದರಿ)'],
  'AC:Rajarajeshwari Nagar': ['Smt. Shobha Naik (demo)', 'ಶ್ರೀಮತಿ ಶೋಭಾ ನಾಯಕ್ (ಮಾದರಿ)'],
  'AC:Kanakapura': ['Sri Basavaraj Hiremath (demo)', 'ಶ್ರೀ ಬಸವರಾಜ್ ಹಿರೇಮಠ (ಮಾದರಿ)'],
  'AC:Yelahanka': ['Sri Naveen Shetty (demo)', 'ಶ್ರೀ ನವೀನ್ ಶೆಟ್ಟಿ (ಮಾದರಿ)'],
  'AC:Kolar': ['Smt. Geetha Narayan (demo)', 'ಶ್ರೀಮತಿ ಗೀತಾ ನಾರಾಯಣ್ (ಮಾದರಿ)'],
  'AC:Tumakuru Rural': ['Sri Chandru Siddappa (demo)', 'ಶ್ರೀ ಚಂದ್ರು ಸಿದ್ದಪ್ಪ (ಮಾದರಿ)'],
  'PC:Bengaluru South': ['Smt. Ananya Rao (demo)', 'ಶ್ರೀಮತಿ ಅನನ್ಯಾ ರಾವ್ (ಮಾದರಿ)'],
  'PC:Bengaluru North': ['Sri Harish Kamath (demo)', 'ಶ್ರೀ ಹರೀಶ್ ಕಾಮತ್ (ಮಾದರಿ)'],
  'PC:Bengaluru Central': ['Smt. Reshma Pasha (demo)', 'ಶ್ರೀಮತಿ ರೇಷ್ಮಾ ಪಾಷಾ (ಮಾದರಿ)'],
  'PC:Chikkaballapur': ['Sri Mohan Kumar (demo)', 'ಶ್ರೀ ಮೋಹನ್ ಕುಮಾರ್ (ಮಾದರಿ)'],
  'PC:Kolar': ['Sri Ramesh Babu (demo)', 'ಶ್ರೀ ರಮೇಶ್ ಬಾಬು (ಮಾದರಿ)'],
  'PC:Tumakuru': ['Smt. Sunitha Hegde (demo)', 'ಶ್ರೀಮತಿ ಸುನೀತಾ ಹೆಗ್ಡೆ (ಮಾದರಿ)'],
};

// Dates are in India time
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = ymd => new Date(ymd + 'T00:00:00Z').getUTCDay();

function seedV4(db) {
  const count = sql => db.prepare(sql).get().c;

  // ── Constituencies and ward mapping ────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM constituencies')) {
    const ins = db.prepare('INSERT INTO constituencies (type, name, name_kn, parent_id) VALUES (?,?,?,?)');
    const pcId = {};
    for (const [n, kn] of PCS) pcId[n] = ins.run('PC', n, kn, null).lastInsertRowid;
    for (const [n, kn, pc, wards] of ACS) {
      const id = ins.run('AC', n, kn, pcId[pc]).lastInsertRowid;
      wards.forEach(w => db.prepare('INSERT OR IGNORE INTO constituency_wards (ac_id, ward) VALUES (?,?)').run(id, w));
    }
  }
  const cons = (type, name) => db.prepare('SELECT * FROM constituencies WHERE type=? AND name=?').get(type, name);

  // ── One representative per constituency ────────────────────────────────────
  db.prepare(`UPDATE representatives SET constituency_id=(SELECT c.id FROM constituencies c
      WHERE c.name=representatives.constituency AND c.type=CASE representatives.office WHEN 'MP' THEN 'PC' ELSE 'AC' END)
    WHERE constituency_id IS NULL`).run();
  for (const [key, [name, kn]] of Object.entries(REPS)) {
    const [type, cname] = key.split(':');
    const c = cons(type, cname);
    if (!c || db.prepare('SELECT id FROM representatives WHERE constituency_id=?').get(c.id)) continue;
    db.prepare(`INSERT INTO representatives (name, name_kn, office, constituency, constituency_kn, party, term_start, term_end, constituency_id)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(name, kn, type === 'PC' ? 'MP' : 'MLA', c.name, c.name_kn, 'Independent',
      type === 'PC' ? '2024-06-04' : '2023-05-20', type === 'PC' ? '2029-06-03' : '2028-05-19', c.id);
  }
  const repOf = (type, cname) => db.prepare('SELECT r.* FROM representatives r JOIN constituencies c ON c.id=r.constituency_id WHERE c.type=? AND c.name=?').get(type, cname);

  // ── Login accounts for two representatives ─────────────────────────────────
  const hash = p => bcrypt.hashSync(p, 8);
  for (const [email, type, cname] of [['mla.jayanagar@prajakeeya.gov', 'AC', 'Jayanagar'], ['mp.bengalurusouth@prajakeeya.gov', 'PC', 'Bengaluru South']]) {
    const rep = repOf(type, cname);
    if (!rep || db.prepare('SELECT id FROM users WHERE email=?').get(email)) continue;
    const uid = db.prepare("INSERT INTO users (name, name_kn, email, password_hash, role) VALUES (?,?,?,?,'representative')")
      .run(rep.name, rep.name_kn, email, hash('rep123')).lastInsertRowid;
    db.prepare('UPDATE representatives SET user_id=? WHERE id=?').run(uid, rep.id);
  }

  // ── Citizens' constituencies from their ward ───────────────────────────────
  db.prepare(`UPDATE users SET mla_ac_id=(SELECT ac_id FROM constituency_wards w WHERE w.ward=users.ward)
    WHERE mla_ac_id IS NULL AND ward IS NOT NULL`).run();
  db.prepare(`UPDATE users SET mp_pc_id=(SELECT parent_id FROM constituencies c WHERE c.id=users.mla_ac_id)
    WHERE mp_pc_id IS NULL AND mla_ac_id IS NOT NULL`).run();
  db.prepare("UPDATE users SET phone='98450 00001' WHERE email='citizen1@gmail.com' AND phone IS NULL").run();

  // ── Call hours and a month of calendar events ──────────────────────────────
  if (!count('SELECT COUNT(*) c FROM rep_availability')) {
    const av = db.prepare('INSERT INTO rep_availability (rep_id, weekday, start_time, end_time, slot_minutes) VALUES (?,?,?,?,20)');
    for (const r of db.prepare('SELECT * FROM representatives').all()) {
      if (r.office === 'MP') { av.run(r.id, 2, '11:00', '13:00'); av.run(r.id, 5, '15:00', '16:00'); }
      else { av.run(r.id, 1, '10:00', '12:00'); av.run(r.id, 4, '10:00', '12:00'); av.run(r.id, 6, '16:00', '17:00'); }
    }
  }
  if (!count('SELECT COUNT(*) c FROM rep_events')) {
    const today = istToday();
    const ev = db.prepare('INSERT INTO rep_events (rep_id, date, start_time, end_time, title, title_kn, kind, location, blocks_calls) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const r of db.prepare('SELECT * FROM representatives').all()) {
      for (let i = 0; i <= 30; i++) {
        const d = addDays(today, i);
        if (r.office === 'MLA' && weekday(d) === 3)
          ev.run(r.id, d, '10:00', '13:00', 'Janata Darshan: open public meeting', 'ಜನತಾ ದರ್ಶನ: ಸಾರ್ವಜನಿಕ ಸಭೆ', 'public_meeting', `${r.constituency} constituency office`, 0);
      }
      if (r.office === 'MLA') {
        for (const k of [8, 9, 10]) ev.run(r.id, addDays(today, k), null, null, 'Legislative Assembly session', 'ವಿಧಾನಸಭೆ ಅಧಿವೇಶನ', 'session', 'Vidhana Soudha', 1);
        ev.run(r.id, addDays(today, 5), '17:00', '19:00', 'Ward walk and site inspection', 'ವಾರ್ಡ್ ಭೇಟಿ ಮತ್ತು ಸ್ಥಳ ಪರಿಶೀಲನೆ', 'visit', r.constituency, 0);
      } else {
        for (const k of [3, 4, 5, 6, 7]) ev.run(r.id, addDays(today, k), null, null, 'Parliament session', 'ಸಂಸತ್ ಅಧಿವೇಶನ', 'session', 'New Delhi', 1);
        ev.run(r.id, addDays(today, 12), '10:00', '17:00', 'Constituency tour', 'ಕ್ಷೇತ್ರ ಪ್ರವಾಸ', 'visit', r.constituency, 0);
      }
    }
  }

  // ── Sample calls ───────────────────────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM rep_calls')) {
    const uid = e => db.prepare('SELECT id FROM users WHERE email=?').get(e)?.id;
    const mla = repOf('AC', 'Jayanagar'), mp = repOf('PC', 'Bengaluru South');
    const nextDay = (from, wd) => { let d = addDays(istToday(), from); while (weekday(d) !== wd) d = addDays(d, 1); return d; };
    const call = db.prepare(`INSERT INTO rep_calls (rep_id, citizen_id, date, start_time, end_time, mode, category, subject, description, phone, status, call_link, rep_note, outcome)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    if (mla && uid('citizen1@gmail.com')) {
      call.run(mla.id, uid('citizen1@gmail.com'), addDays(istToday(), -9), '10:00', '10:20', 'phone', 'Public safety',
        'Streetlights out near the government school', 'Eleven streetlights on 30th Cross have been off for a month. Children walk home in the dark after tuition.',
        '98450 00001', 'completed', null, null, 'BESCOM asked to restore lights within 7 days; follow-up grievance opened.');
      call.run(mla.id, uid('citizen1@gmail.com'), nextDay(1, 4), '10:20', '10:40', 'video', 'Water supply / sanitation',
        'Sewage overflowing on 9th Main for three weeks', 'Sewage has been overflowing onto 9th Main for three weeks. Two complaints to the water board are still open and residents are falling ill.',
        '98450 00001', 'confirmed', 'https://meet.jit.si/prajakeeya-call-demo-1', 'Please keep the complaint numbers ready.', null);
    }
    if (mp && uid('citizen2@gmail.com'))
      call.run(mp.id, uid('citizen2@gmail.com'), nextDay(8, 2), '11:00', '11:20', 'phone', 'Health emergency',
        'PHC has had no doctor for two months', 'The primary health centre serving our area has had no doctor for two months. Patients are sent 15 km away, even for emergencies.',
        null, 'requested', null, null, null);
  }
}

module.exports = { seedV4, istToday, addDays, weekday };
