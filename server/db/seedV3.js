/**
 * Demo data for the accountability / responsibility / transparency suite.
 * Idempotent: every block checks before inserting, so it is safe on every start
 * and on databases created by older versions.
 * All people, firms and representatives here are fictional.
 */
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { writeBlock } = require('../services/ledger');
const { seal } = require('../services/secrets');

const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

function seedV3(db) {
  const hash = p => bcrypt.hashSync(p, 8);
  const uid = email => db.prepare('SELECT id FROM users WHERE email=?').get(email)?.id;
  const deptId = name => db.prepare('SELECT id FROM departments WHERE name=?').get(name)?.id;
  const count = (sql, ...a) => db.prepare(sql).get(...a).c;

  // ── System actor (cannot log in) ───────────────────────────────────────────
  if (!uid('system@prajakeeya.gov')) {
    db.prepare(`INSERT INTO users (name, name_kn, email, password_hash, role, is_active) VALUES (?,?,?,?, 'admin', 0)`)
      .run('Sakala System', 'ಸಕಾಲ ವ್ಯವಸ್ಥೆ', 'system@prajakeeya.gov', hash(crypto.randomBytes(24).toString('hex')));
  }

  // ── Officer hierarchy: department heads and supervisors ────────────────────
  const heads = [
    { email: 'head.revenue@prajakeeya.gov', name: 'Deputy Commissioner Rao', kn: 'ಉಪ ಆಯುಕ್ತ ರಾವ್', dept: 'Revenue Department' },
    { email: 'head.pwd@prajakeeya.gov', name: 'Chief Engineer Shetty', kn: 'ಮುಖ್ಯ ಎಂಜಿನಿಯರ್ ಶೆಟ್ಟಿ', dept: 'Public Works Department' },
    { email: 'head.health@prajakeeya.gov', name: 'District Health Officer Kavitha', kn: 'ಜಿಲ್ಲಾ ಆರೋಗ್ಯಾಧಿಕಾರಿ ಕವಿತಾ', dept: 'Health Department' },
    { email: 'head.education@prajakeeya.gov', name: 'Deputy Director Iqbal', kn: 'ಉಪ ನಿರ್ದೇಶಕ ಇಕ್ಬಾಲ್', dept: 'Education Department' },
    { email: 'head.welfare@prajakeeya.gov', name: 'Joint Director Suma', kn: 'ಜಂಟಿ ನಿರ್ದೇಶಕಿ ಸುಮಾ', dept: 'Social Welfare Department' },
    { email: 'head.water@prajakeeya.gov', name: 'Superintending Engineer Gowda', kn: 'ಅಧೀಕ್ಷಕ ಎಂಜಿನಿಯರ್ ಗೌಡ', dept: 'Water Resources Department' },
  ];
  for (const h of heads) {
    if (!uid(h.email) && deptId(h.dept)) {
      db.prepare(`INSERT INTO users (name, name_kn, email, password_hash, role, dept_id, is_dept_head) VALUES (?,?,?,?, 'officer', ?, 1)`)
        .run(h.name, h.kn, h.email, hash('officer123'), deptId(h.dept));
    }
  }
  if (!uid('officer4@prajakeeya.gov') && deptId('Revenue Department')) {
    db.prepare(`INSERT INTO users (name, name_kn, email, password_hash, role, dept_id) VALUES (?,?,?,?, 'officer', ?)`)
      .run('Officer Harish', 'ಅಧಿಕಾರಿ ಹರೀಶ್', 'officer4@prajakeeya.gov', hash('officer123'), deptId('Revenue Department'));
  }
  const sup = [
    ['officer1@prajakeeya.gov', 'head.revenue@prajakeeya.gov'],
    ['officer4@prajakeeya.gov', 'head.revenue@prajakeeya.gov'],
    ['officer2@prajakeeya.gov', 'head.pwd@prajakeeya.gov'],
    ['officer3@prajakeeya.gov', 'head.health@prajakeeya.gov'],
  ];
  for (const [o, s] of sup) {
    if (uid(o) && uid(s)) db.prepare('UPDATE users SET supervisor_id=? WHERE id=? AND supervisor_id IS NULL').run(uid(s), uid(o));
  }
  // Officer Manjula's ID — used by the beneficial-ownership conflict demo
  db.prepare("UPDATE users SET aadhaar_id='1234-5678-7777' WHERE email='officer3@prajakeeya.gov' AND aadhaar_id IS NULL").run();
  const names_kn = {
    'citizen1@gmail.com': 'ರವಿ ಕುಮಾರ್', 'citizen2@gmail.com': 'ಪ್ರಿಯಾ ಶರ್ಮಾ', 'citizen3@gmail.com': 'ಸುರೇಶ್ ಪಾಟೀಲ್',
    'officer1@prajakeeya.gov': 'ಅಧಿಕಾರಿ ನಾಗರಾಜ್', 'officer2@prajakeeya.gov': 'ಅಧಿಕಾರಿ ದೀಪಾ', 'officer3@prajakeeya.gov': 'ಅಧಿಕಾರಿ ಮಂಜುಳಾ',
  };
  for (const [e, kn] of Object.entries(names_kn)) db.prepare('UPDATE users SET name_kn=? WHERE email=? AND name_kn IS NULL').run(kn, e);

  // Citizen wards
  [['citizen1@gmail.com', 'Jayanagar'], ['citizen2@gmail.com', 'Jayanagar'], ['citizen3@gmail.com', 'Yelahanka']]
    .forEach(([e, w]) => db.prepare('UPDATE users SET ward=? WHERE email=? AND ward IS NULL').run(w, e));

  // ── Rejection reasons (fixed list) ─────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM rejection_reasons')) {
    const rr = [
      ['DOC-01', 'Mandatory document missing', 'ಕಡ್ಡಾಯ ದಾಖಲೆ ಲಭ್ಯವಿಲ್ಲ', 'Citizen Charter, document list for the service'],
      ['DOC-02', 'Document illegible or expired', 'ದಾಖಲೆ ಓದಲಾಗದು ಅಥವಾ ಅವಧಿ ಮೀರಿದೆ', 'Citizen Charter, document validity'],
      ['ELIG-01', 'Applicant not eligible under scheme rules', 'ಯೋಜನೆಯ ನಿಯಮಗಳ ಪ್ರಕಾರ ಅರ್ಜಿದಾರರು ಅರ್ಹರಲ್ಲ', 'Scheme guidelines, eligibility clause'],
      ['ELIG-02', 'Income above the notified limit', 'ಆದಾಯ ಅಧಿಸೂಚಿತ ಮಿತಿಗಿಂತ ಹೆಚ್ಚು', 'Government Order on income ceiling'],
      ['JUR-01', 'Outside this office\'s jurisdiction', 'ಈ ಕಚೇರಿಯ ವ್ಯಾಪ್ತಿಯ ಹೊರಗೆ', 'Karnataka Sakala Services Act 2011, Schedule'],
      ['DUP-01', 'Duplicate of an earlier application', 'ಹಿಂದಿನ ಅರ್ಜಿಯ ನಕಲು', 'Office procedure manual, duplicate check'],
      ['VER-01', 'Field verification found false information', 'ಸ್ಥಳ ಪರಿಶೀಲನೆಯಲ್ಲಿ ತಪ್ಪು ಮಾಹಿತಿ ಪತ್ತೆ', 'Section 198, Indian Penal Code (false information)'],
      ['TECH-01', 'Technical norms not met (plan/site)', 'ತಾಂತ್ರಿಕ ಮಾನದಂಡಗಳನ್ನು ಪೂರೈಸಿಲ್ಲ (ನಕ್ಷೆ/ಸ್ಥಳ)', 'Building bye-laws / zoning regulations'],
    ];
    const ins = db.prepare('INSERT INTO rejection_reasons (code, title, title_kn, rule_ref) VALUES (?,?,?,?)');
    rr.forEach(r => ins.run(...r));
  }
  db.prepare("UPDATE files SET rejection_code='DOC-01' WHERE status='rejected' AND rejection_code IS NULL").run();

  // ── Citizen charter (services) ─────────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM services')) {
    const S = [
      ['INC', 'Income Certificate', 'ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ', 'income_certificate', 'Revenue Department', 168, 25,
        ['Aadhaar card', 'Ration card', 'Salary slip or self-declaration of income', 'Passport photo'],
        ['ಆಧಾರ್ ಕಾರ್ಡ್', 'ಪಡಿತರ ಚೀಟಿ', 'ವೇತನ ಚೀಟಿ ಅಥವಾ ಆದಾಯದ ಸ್ವಯಂ ಘೋಷಣೆ', 'ಪಾಸ್‌ಪೋರ್ಟ್ ಫೋಟೋ'],
        'Village Accountant → Revenue Inspector → Tahsildar', 'ಗ್ರಾಮ ಲೆಕ್ಕಿಗ → ಕಂದಾಯ ನಿರೀಕ್ಷಕ → ತಹಶೀಲ್ದಾರ್',
        'Certificate of annual family income for schemes, scholarships and loans.', 'ಯೋಜನೆಗಳು, ವಿದ್ಯಾರ್ಥಿವೇತನ ಮತ್ತು ಸಾಲಕ್ಕಾಗಿ ಕುಟುಂಬದ ವಾರ್ಷಿಕ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ.'],
      ['CST', 'Caste Certificate', 'ಜಾತಿ ಪ್ರಮಾಣಪತ್ರ', 'caste_certificate', 'Revenue Department', 360, 25,
        ['Aadhaar card', 'School leaving certificate', 'Caste certificate of father or relative'],
        ['ಆಧಾರ್ ಕಾರ್ಡ್', 'ಶಾಲೆ ಬಿಡುವ ಪ್ರಮಾಣಪತ್ರ', 'ತಂದೆ ಅಥವಾ ಸಂಬಂಧಿಯ ಜಾತಿ ಪ್ರಮಾಣಪತ್ರ'],
        'Revenue Inspector → Tahsildar', 'ಕಂದಾಯ ನಿರೀಕ್ಷಕ → ತಹಶೀಲ್ದಾರ್',
        'Proof of caste for reservation and welfare schemes.', 'ಮೀಸಲಾತಿ ಮತ್ತು ಕಲ್ಯಾಣ ಯೋಜನೆಗಳಿಗೆ ಜಾತಿಯ ಪುರಾವೆ.'],
      ['DOM', 'Domicile (Residence) Certificate', 'ವಾಸಸ್ಥಳ ಪ್ರಮಾಣಪತ್ರ', 'domicile_certificate', 'Revenue Department', 168, 25,
        ['Aadhaar card', 'Electricity bill or rent agreement', 'Voter ID'],
        ['ಆಧಾರ್ ಕಾರ್ಡ್', 'ವಿದ್ಯುತ್ ಬಿಲ್ ಅಥವಾ ಬಾಡಿಗೆ ಒಪ್ಪಂದ', 'ಮತದಾರರ ಗುರುತಿನ ಚೀಟಿ'],
        'Village Accountant → Tahsildar', 'ಗ್ರಾಮ ಲೆಕ್ಕಿಗ → ತಹಶೀಲ್ದಾರ್',
        'Proof that you have lived in Karnataka for the required years.', 'ನೀವು ಕರ್ನಾಟಕದಲ್ಲಿ ಅಗತ್ಯ ವರ್ಷಗಳಿಂದ ವಾಸಿಸುತ್ತಿರುವ ಪುರಾವೆ.'],
      ['MUT', 'Land Record Mutation', 'ಭೂ ದಾಖಲೆ ಖಾತಾ ಬದಲಾವಣೆ', 'land_record', 'Revenue Department', 720, 35,
        ['Registered sale deed', 'Latest RTC (Pahani)', 'Encumbrance certificate', 'Aadhaar card'],
        ['ನೋಂದಾಯಿತ ಕ್ರಯಪತ್ರ', 'ಇತ್ತೀಚಿನ ಆರ್‌ಟಿಸಿ (ಪಹಣಿ)', 'ಋಣಭಾರ ಪ್ರಮಾಣಪತ್ರ', 'ಆಧಾರ್ ಕಾರ್ಡ್'],
        'Revenue Inspector → Tahsildar', 'ಕಂದಾಯ ನಿರೀಕ್ಷಕ → ತಹಶೀಲ್ದಾರ್',
        'Update land ownership in revenue records after a sale or inheritance.', 'ಮಾರಾಟ ಅಥವಾ ಉತ್ತರಾಧಿಕಾರದ ನಂತರ ಕಂದಾಯ ದಾಖಲೆಗಳಲ್ಲಿ ಮಾಲೀಕತ್ವ ಬದಲಾವಣೆ.'],
      ['BPA', 'Building Plan Approval', 'ಕಟ್ಟಡ ನಕ್ಷೆ ಅನುಮೋದನೆ', 'building_permit', 'Public Works Department', 720, 500,
        ['Building plan by licensed architect', 'Khata certificate', 'Tax paid receipt', 'Structural stability certificate'],
        ['ಪರವಾನಗಿ ಹೊಂದಿದ ವಾಸ್ತುಶಿಲ್ಪಿ ತಯಾರಿಸಿದ ನಕ್ಷೆ', 'ಖಾತಾ ಪ್ರಮಾಣಪತ್ರ', 'ತೆರಿಗೆ ಪಾವತಿ ರಸೀದಿ', 'ರಚನಾ ಸ್ಥಿರತೆ ಪ್ರಮಾಣಪತ್ರ'],
        'Assistant Engineer → Executive Engineer', 'ಸಹಾಯಕ ಎಂಜಿನಿಯರ್ → ಕಾರ್ಯಪಾಲಕ ಎಂಜಿನಿಯರ್',
        'Permission to construct a building as per bye-laws.', 'ಉಪನಿಯಮಗಳ ಪ್ರಕಾರ ಕಟ್ಟಡ ನಿರ್ಮಿಸಲು ಅನುಮತಿ.'],
      ['WTR', 'New Water Connection', 'ಹೊಸ ನೀರಿನ ಸಂಪರ್ಕ', 'utility_connection', 'Water Resources Department', 168, 200,
        ['Khata certificate', 'Property tax receipt', 'Plumber estimate'],
        ['ಖಾತಾ ಪ್ರಮಾಣಪತ್ರ', 'ಆಸ್ತಿ ತೆರಿಗೆ ರಸೀದಿ', 'ಪ್ಲಂಬರ್ ಅಂದಾಜು'],
        'Assistant Engineer (Water)', 'ಸಹಾಯಕ ಎಂಜಿನಿಯರ್ (ನೀರು)',
        'Domestic drinking water connection.', 'ಗೃಹ ಬಳಕೆಯ ಕುಡಿಯುವ ನೀರಿನ ಸಂಪರ್ಕ.'],
      ['PEN', 'Old Age Pension', 'ವೃದ್ಧಾಪ್ಯ ವೇತನ', 'pension', 'Social Welfare Department', 720, 0,
        ['Aadhaar card', 'Age proof', 'Bank passbook', 'BPL card'],
        ['ಆಧಾರ್ ಕಾರ್ಡ್', 'ವಯಸ್ಸಿನ ಪುರಾವೆ', 'ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್', 'ಬಿಪಿಎಲ್ ಕಾರ್ಡ್'],
        'Village Accountant → Tahsildar', 'ಗ್ರಾಮ ಲೆಕ್ಕಿಗ → ತಹಶೀಲ್ದಾರ್',
        'Monthly pension for citizens aged 60 and above.', '60 ವರ್ಷ ಮೇಲ್ಪಟ್ಟ ನಾಗರಿಕರಿಗೆ ಮಾಸಿಕ ಪಿಂಚಣಿ.'],
      ['RAT', 'Ration Card Update', 'ಪಡಿತರ ಚೀಟಿ ತಿದ್ದುಪಡಿ', 'ration_card', 'Social Welfare Department', 360, 0,
        ['Existing ration card', 'Aadhaar of all members'],
        ['ಈಗಿನ ಪಡಿತರ ಚೀಟಿ', 'ಎಲ್ಲಾ ಸದಸ್ಯರ ಆಧಾರ್'],
        'Food Inspector', 'ಆಹಾರ ನಿರೀಕ್ಷಕ',
        'Add or remove family members, or change address.', 'ಕುಟುಂಬ ಸದಸ್ಯರ ಸೇರ್ಪಡೆ/ತೆಗೆದುಹಾಕುವಿಕೆ ಅಥವಾ ವಿಳಾಸ ಬದಲಾವಣೆ.'],
      ['SCH', 'Post-Matric Scholarship', 'ಮೆಟ್ರಿಕ್ ನಂತರದ ವಿದ್ಯಾರ್ಥಿವೇತನ', 'scholarship', 'Education Department', 360, 0,
        ['Marks card', 'Income certificate', 'Caste certificate', 'Bank passbook'],
        ['ಅಂಕಪಟ್ಟಿ', 'ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ', 'ಜಾತಿ ಪ್ರಮಾಣಪತ್ರ', 'ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್'],
        'Block Education Officer', 'ಕ್ಷೇತ್ರ ಶಿಕ್ಷಣಾಧಿಕಾರಿ',
        'Financial help for students from eligible families.', 'ಅರ್ಹ ಕುಟುಂಬಗಳ ವಿದ್ಯಾರ್ಥಿಗಳಿಗೆ ಆರ್ಥಿಕ ನೆರವು.'],
      ['MED', 'Medical Reimbursement', 'ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ', 'health_benefit', 'Health Department', 360, 0,
        ['Hospital bills', 'Discharge summary', 'Doctor certificate', 'Bank passbook'],
        ['ಆಸ್ಪತ್ರೆ ಬಿಲ್‌ಗಳು', 'ಡಿಸ್ಚಾರ್ಜ್ ಸಾರಾಂಶ', 'ವೈದ್ಯರ ಪ್ರಮಾಣಪತ್ರ', 'ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್'],
        'District Health Officer', 'ಜಿಲ್ಲಾ ಆರೋಗ್ಯಾಧಿಕಾರಿ',
        'Refund of eligible medical expenses for government scheme members.', 'ಸರ್ಕಾರಿ ಯೋಜನೆ ಸದಸ್ಯರ ಅರ್ಹ ವೈದ್ಯಕೀಯ ವೆಚ್ಚ ಮರುಪಾವತಿ.'],
    ];
    const ins = db.prepare(`INSERT INTO services (code, name, name_kn, category, dept_id, sla_hours, fee, documents_json, documents_kn_json,
      owner_role, owner_role_kn, description, description_kn) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const s of S) {
      ins.run(s[0], s[1], s[2], s[3], deptId(s[4]), s[5], s[6], JSON.stringify(s[7]), JSON.stringify(s[8]), s[9], s[10], s[11], s[12]);
    }
    // Link existing files to their service by category
    db.prepare('UPDATE files SET service_id=(SELECT id FROM services s WHERE s.category=files.category) WHERE service_id IS NULL').run();
  }

  // ── Project wards and coordinates ──────────────────────────────────────────
  const geo = [
    ['NH-209%', 'Kengeri', 12.9177, 77.4838],
    ['Primary Health Center%', 'Yelahanka', 13.1007, 77.5963],
    ['Smart Water Meters%', 'Hebbal', 13.0358, 77.5970],
    ['Government High School%', 'Kolar Town', 13.1367, 78.1292],
    ['Rural Road Connectivity%', 'Tumkur Rural', 13.3409, 77.1010],
    ['Sewage Treatment Plant%', 'Electronic City', 12.8452, 77.6602],
    ['Demo Road Repair%', 'Jayanagar', 12.9250, 77.5938],
  ];
  for (const [t, w, la, ln] of geo) db.prepare('UPDATE projects SET ward=?, lat=?, lng=? WHERE title LIKE ? AND ward IS NULL').run(w, la, ln, t);

  // A Jayanagar works project with a payment, for the social audit
  if (!db.prepare("SELECT id FROM projects WHERE title='Jayanagar 4th Block Drain Desilting'").get() && deptId('Public Works Department')) {
    const p = db.prepare(`INSERT INTO projects (title, description, dept_id, contractor_id, contractor_name, budget, actual_cost, start_date, expected_end_date,
        status, completion_pct, location, category, is_public, ward, lat, lng) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`)
      .run('Jayanagar 4th Block Drain Desilting', 'Desilting of 3.2 km storm water drains before monsoon.', deptId('Public Works Department'),
        uid('contractor1@gmail.com'), 'Rajesh Constructions Pvt Ltd', 1800000, 1800000, '2026-04-01', '2026-05-31', 'completed', 100,
        '4th Block, Jayanagar, Bengaluru', 'Road Infrastructure', 'Jayanagar', 12.9279, 77.5826);
    db.prepare(`INSERT INTO purchase_orders (vendor_name, amount, description, dept_id, created_by, status, match_status, paid_at, project_id)
      VALUES (?,?,?,?,?,'paid','matched','2026-06-05T10:00:00',?)`)
      .run('Rajesh Constructions Pvt Ltd', 1800000, 'Drain desilting — Jayanagar 4th Block', deptId('Public Works Department'), uid('officer2@prajakeeya.gov'), p.lastInsertRowid);
  }
  db.prepare("UPDATE beneficiaries SET ward='Jayanagar' WHERE ward IS NULL AND name IN ('Kamala Devi','Ramu Nayak','Geetha Bai','Deepak Kumar')").run();
  db.prepare("UPDATE beneficiaries SET ward='Yelahanka' WHERE ward IS NULL AND name IN ('Mohan Lal','Usha Rani','Prakash BM','Santosh Kumar')").run();

  // ── Milestones for NH-209 (with milestone-linked POs) ──────────────────────
  const nh = db.prepare("SELECT * FROM projects WHERE title LIKE 'NH-209%'").get();
  if (nh && !count('SELECT COUNT(*) c FROM project_milestones WHERE project_id=?', nh.id)) {
    const ms = [
      ['Site survey and alignment', 850000, '2026-04-15', 'paid'],
      ['GSB layer — first 20 km', 2125000, '2026-05-31', 'verified'],
      ['WMM layer — full 42 km', 2550000, '2026-08-31', 'pending'],
      ['DBM + BC surfacing and markings', 2975000, '2026-10-31', 'pending'],
    ];
    const ids = ms.map((m, i) => db.prepare(`INSERT INTO project_milestones (project_id, seq, title, amount, due_date, status, verified_by, verified_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(nh.id, i + 1, m[0], m[1], m[2], m[3],
      ['paid', 'verified'].includes(m[3]) ? uid('officer2@prajakeeya.gov') : null,
      ['paid', 'verified'].includes(m[3]) ? m[2] : null).lastInsertRowid);
    const pwd = deptId('Public Works Department');
    const po2 = db.prepare(`INSERT INTO purchase_orders (vendor_name, amount, description, dept_id, created_by, status, project_id, milestone_id)
      VALUES (?,?,?,?,?,'gr_submitted',?,?)`).run('Rajesh Constructions Pvt Ltd', 2125000, 'NH-209 milestone 2 — GSB layer', pwd, uid('officer2@prajakeeya.gov'), nh.id, ids[1]);
    db.prepare('INSERT INTO goods_receipts (po_id, received_by, quantity_received, notes) VALUES (?,?,?,?)')
      .run(po2.lastInsertRowid, uid('officer2@prajakeeya.gov'), 1, 'GSB layer measured and accepted for km 0-20.');
    const po3 = db.prepare(`INSERT INTO purchase_orders (vendor_name, amount, description, dept_id, created_by, status, project_id, milestone_id)
      VALUES (?,?,?,?,?,'gr_submitted',?,?)`).run('Rajesh Constructions Pvt Ltd', 2550000, 'NH-209 milestone 3 — WMM layer', pwd, uid('officer2@prajakeeya.gov'), nh.id, ids[2]);
    db.prepare('INSERT INTO goods_receipts (po_id, received_by, quantity_received, notes) VALUES (?,?,?,?)')
      .run(po3.lastInsertRowid, uid('officer2@prajakeeya.gov'), 1, 'Contractor claims WMM complete — awaiting milestone proof.');
  }

  // ── Beneficial owners ──────────────────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM beneficial_owners')) {
    const bo = [
      ['contractor1@gmail.com', 'Rajesh Kumar Gowda', 'XXXX-1101', 60, 'Managing Director'],
      ['contractor1@gmail.com', 'Sunita Gowda', 'XXXX-1102', 40, 'Director'],
      ['contractor2@gmail.com', 'Anil Shetty', 'XXXX-2201', 100, 'Proprietor'],
      ['contractor3@gmail.com', 'M. Manjula', '1234-5678-7777', 51, 'Director'],
      ['contractor3@gmail.com', 'Farhan Ali', 'XXXX-3302', 49, 'Director'],
    ];
    bo.forEach(b => uid(b[0]) && db.prepare('INSERT INTO beneficial_owners (contractor_id, owner_name, id_number, share_pct, relation) VALUES (?,?,?,?,?)')
      .run(uid(b[0]), b[1], b[2], b[3], b[4]));
  }

  // ── Historical tenders that trip procurement red flags ─────────────────────
  if (!db.prepare("SELECT id FROM tenders WHERE title='Storm Water Drain - Jayanagar 9th Block'").get() && deptId('Public Works Department')) {
    const admin = uid('admin@prajakeeya.gov');
    const mk = (title, dept, budget, created, deadline, bids, winnerIdx) => {
      const t = db.prepare(`INSERT INTO tenders (title, description, dept_id, budget, deadline, status, criteria_json, category, created_by, created_at, awarded_at)
        VALUES (?,?,?,?,?, 'awarded', ?, 'Road Works', ?, ?, ?)`)
        .run(title, 'Historical tender (demo data).', deptId(dept), budget, deadline, JSON.stringify([{ name: 'Price', weight: 60 }, { name: 'Technical', weight: 40 }]),
          admin, created, deadline);
      const ids = bids.map(b => db.prepare(`INSERT INTO bids (tender_id, contractor_id, vendor_name, vendor_email, amount, technical_score, proposal, revealed, is_winner, submitted_at)
        VALUES (?,?,?,?,?,?,?,1,?,?)`).run(t.lastInsertRowid, b[0] ? uid(b[0]) : null, b[1], b[2], b[3], b[4], 'Standard specification.', 0, created).lastInsertRowid);
      db.prepare('UPDATE bids SET is_winner=1 WHERE id=?').run(ids[winnerIdx]);
      db.prepare('UPDATE tenders SET winner_bid_id=? WHERE id=?').run(ids[winnerIdx], t.lastInsertRowid);
    };
    mk('Storm Water Drain - Jayanagar 9th Block', 'Public Works Department', 4950000, '2026-03-01', '2026-03-05', [
      ['contractor1@gmail.com', 'Rajesh Constructions Pvt Ltd', 'contractor1@gmail.com', 4890000, 74],
      [null, 'Karnataka Road Builders', 'roadbuilders@example.com', 5100000, 70],
    ], 0);
    mk('Footpath Repair - Basavanagudi', 'Public Works Department', 985000, '2026-02-10', '2026-03-10', [
      ['contractor1@gmail.com', 'Rajesh Constructions Pvt Ltd', 'contractor1@gmail.com', 975000, 72],
      [null, 'Karnataka Road Builders', 'roadbuilders@example.com', 992000, 69],
    ], 0);
    mk('Hospital Laundry Services - Yelahanka PHC', 'Health Department', 640000, '2026-05-01', '2026-05-20', [
      ['contractor2@gmail.com', 'BuildRight Infra Solutions', 'contractor2@gmail.com', 630000, 80],
    ], 0);
  }

  // ── Delegation (planned leave next week) ───────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM delegations') && uid('officer1@prajakeeya.gov') && uid('officer4@prajakeeya.gov')) {
    db.prepare('INSERT INTO delegations (officer_id, substitute_id, start_date, end_date, reason, created_by) VALUES (?,?,?,?,?,?)')
      .run(uid('officer1@prajakeeya.gov'), uid('officer4@prajakeeya.gov'), day(7), day(14), 'Earned leave (approved by Deputy Commissioner)', uid('officer1@prajakeeya.gov'));
  }

  // ── Appeal demo + ratings ──────────────────────────────────────────────────
  const med = db.prepare("SELECT * FROM files WHERE title='Medical Reimbursement Claim' AND status='rejected'").get();
  if (med && !db.prepare('SELECT id FROM appeals WHERE file_id=?').get(med.id) && uid('head.health@prajakeeya.gov')) {
    db.prepare(`INSERT INTO appeals (file_id, citizen_id, original_officer_id, appellate_officer_id, grounds) VALUES (?,?,?,?,?)`)
      .run(med.id, med.citizen_id, med.officer_id, uid('head.health@prajakeeya.gov'),
        'All hospital bills and the discharge summary were attached. The rejection says documents are missing, which is wrong.');
  }
  if (!count('SELECT COUNT(*) c FROM officer_ratings')) {
    const rated = db.prepare("SELECT id, citizen_id, officer_id FROM files WHERE status IN ('approved','rejected') AND officer_id IS NOT NULL").all();
    const scores = [5, 4, 5, 3, 4, 2, 5, 4, 3, 5];
    rated.forEach((f, i) => db.prepare('INSERT OR IGNORE INTO officer_ratings (file_id, citizen_id, officer_id, rating) VALUES (?,?,?,?)')
      .run(f.id, f.citizen_id, f.officer_id, scores[i % scores.length]));
  }

  // ── Whistleblower tip (sealed) ─────────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM whistleblower_tips')) {
    const code = 'WB-DEMO00000001';
    db.prepare('INSERT INTO whistleblower_tips (receipt_hash, category, dept_id, sealed_payload, status) VALUES (?,?,?,?,?)')
      .run(crypto.createHash('sha256').update(code).digest('hex'), 'tender_rigging', deptId('Public Works Department'),
        seal({ message: 'The drain tender in Jayanagar 9th Block was published for only four days and the losing bidder is a relative of the winner.', evidence_description: 'Tender notice dates; company registry records', submitted_at: '2026-06-20T08:00:00Z' }, 'WHISTLE_KEY'),
        'under_investigation');
  }

  // ── Social audit (Jayanagar) ───────────────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM social_audits')) {
    const a = db.prepare('INSERT INTO social_audits (ward, title, closes_on, created_by) VALUES (?,?,?,?)')
      .run('Jayanagar', 'Jayanagar ward social audit 2026', day(30), uid('admin@prajakeeya.gov'));
    const ins = db.prepare('INSERT INTO social_audit_items (audit_id, item_type, ref_id, label, amount) VALUES (?,?,?,?,?)');
    db.prepare("SELECT * FROM projects WHERE ward='Jayanagar'").all()
      .forEach(p => ins.run(a.lastInsertRowid, 'work', p.id, `${p.title} — ${p.completion_pct}% complete (${p.status})`, p.budget));
    db.prepare("SELECT po.*, p.title AS pt FROM purchase_orders po JOIN projects p ON p.id=po.project_id WHERE p.ward='Jayanagar' AND po.status IN ('matched','paid')").all()
      .forEach(po => ins.run(a.lastInsertRowid, 'payment', po.id, `Payment to ${po.vendor_name} for ${po.pt}`, po.amount));
    db.prepare("SELECT * FROM beneficiaries WHERE ward='Jayanagar' AND status IN ('approved','verified')").all()
      .forEach(b => ins.run(a.lastInsertRowid, 'beneficiary', b.id, `${b.name} — ${b.scheme}`, b.amount));
    const drain = db.prepare("SELECT i.id FROM social_audit_items i WHERE i.audit_id=? AND i.label LIKE 'Jayanagar 4th Block Drain%'").get(a.lastInsertRowid);
    if (drain && uid('citizen2@gmail.com')) {
      db.prepare("INSERT INTO social_audit_responses (item_id, citizen_id, verdict, comment) VALUES (?,?,'dispute',?)")
        .run(drain.id, uid('citizen2@gmail.com'), 'Only the main road drain was cleaned. Cross roads 3 to 7 still flood.');
    }
  }

  // ── Participatory budgeting (Jayanagar) ────────────────────────────────────
  if (!count('SELECT COUNT(*) c FROM pb_cycles')) {
    const c = db.prepare(`INSERT INTO pb_cycles (ward, title, total_amount, votes_per_citizen, status, dept_id, created_by) VALUES (?,?,?,?, 'voting', ?, ?)`)
      .run('Jayanagar', 'Jayanagar ward budget 2026-27', 2500000, 3, deptId('Public Works Department'), uid('admin@prajakeeya.gov'));
    const P = [
      ['citizen1@gmail.com', 'LED street lights on Mysore Road cross roads', 'Replace 60 sodium lamps with LED and add 20 new poles.', 900000],
      ['citizen2@gmail.com', 'Footpath with ramps near Jayanagar market', 'Wheelchair-friendly footpath for 600 m.', 1200000],
      ['citizen3@gmail.com', 'Rainwater harvesting in 4 ward parks', 'Recharge pits and storage in public parks.', 700000],
      ['citizen1@gmail.com', 'Open-air gym in 7th Block park', 'Outdoor fitness equipment for residents.', 450000],
    ];
    const ids = P.map(p => db.prepare('INSERT INTO pb_proposals (cycle_id, citizen_id, title, description, cost) VALUES (?,?,?,?,?)')
      .run(c.lastInsertRowid, uid(p[0]), p[1], p[2], p[3]).lastInsertRowid);
    [[0, 'citizen1@gmail.com'], [0, 'citizen2@gmail.com'], [1, 'citizen2@gmail.com'], [2, 'citizen1@gmail.com']]
      .forEach(([i, e]) => db.prepare('INSERT INTO pb_votes (proposal_id, cycle_id, citizen_id) VALUES (?,?,?)').run(ids[i], c.lastInsertRowid, uid(e)));
  }

  // ── Representatives and promises (fictional) ───────────────────────────────
  if (!count('SELECT COUNT(*) c FROM representatives')) {
    const r1 = db.prepare('INSERT INTO representatives (name, name_kn, office, constituency, constituency_kn, party, term_start, term_end) VALUES (?,?,?,?,?,?,?,?)')
      .run('Smt. Lakshmi Ramesh (demo)', 'ಶ್ರೀಮತಿ ಲಕ್ಷ್ಮಿ ರಮೇಶ್ (ಮಾದರಿ)', 'MLA', 'Jayanagar', 'ಜಯನಗರ', 'Independent', '2023-05-20', '2028-05-19').lastInsertRowid;
    const r2 = db.prepare('INSERT INTO representatives (name, name_kn, office, constituency, constituency_kn, party, term_start, term_end) VALUES (?,?,?,?,?,?,?,?)')
      .run('Sri Mahesh Kulkarni (demo)', 'ಶ್ರೀ ಮಹೇಶ್ ಕುಲಕರ್ಣಿ (ಮಾದರಿ)', 'MP', 'Bengaluru Rural', 'ಬೆಂಗಳೂರು ಗ್ರಾಮಾಂತರ', 'Independent', '2024-06-04', '2029-06-03').lastInsertRowid;
    const pid = t => db.prepare('SELECT id FROM projects WHERE title LIKE ?').get(t)?.id;
    const pr = (rep, text, kn, cat, made, target, projLike) => {
      const id = db.prepare('INSERT INTO promises (rep_id, text, text_kn, category, made_on, target_date, source) VALUES (?,?,?,?,?,?,?)')
        .run(rep, text, kn, cat, made, target, 'Election manifesto (demo)').lastInsertRowid;
      (projLike || []).forEach(t => pid(t) && db.prepare('INSERT INTO promise_projects (promise_id, project_id) VALUES (?,?)').run(id, pid(t)));
    };
    pr(r1, 'No flooding in Jayanagar before the 2026 monsoon', '2026ರ ಮುಂಗಾರಿಗೆ ಮುನ್ನ ಜಯನಗರದಲ್ಲಿ ನೆರೆ ಇಲ್ಲ', 'Drainage', '2023-04-10', '2026-06-01', ['Jayanagar 4th Block Drain%']);
    pr(r1, 'Resurface every damaged road in the ward', 'ವಾರ್ಡ್‌ನ ಹಾಳಾದ ಎಲ್ಲಾ ರಸ್ತೆಗಳ ಮರುಡಾಂಬರೀಕರಣ', 'Roads', '2023-04-10', '2027-03-31', ['Demo Road Repair%']);
    pr(r1, 'A new government school building in the constituency', 'ಕ್ಷೇತ್ರದಲ್ಲಿ ಹೊಸ ಸರ್ಕಾರಿ ಶಾಲಾ ಕಟ್ಟಡ', 'Education', '2023-04-10', '2026-03-31', []);
    pr(r2, 'Four-lane NH-209 to Ramanagara', 'ರಾಮನಗರಕ್ಕೆ ಚತುಷ್ಪಥ ಎನ್‌ಎಚ್-209', 'Roads', '2024-03-15', '2026-10-31', ['NH-209%']);
    pr(r2, 'All-weather roads for every village in Tumkur', 'ತುಮಕೂರಿನ ಪ್ರತಿ ಗ್ರಾಮಕ್ಕೂ ಸರ್ವಋತು ರಸ್ತೆ', 'Roads', '2024-03-15', '2027-06-30', ['Rural Road Connectivity%']);
    pr(r2, 'A working PHC within 5 km of every home', 'ಪ್ರತಿ ಮನೆಯಿಂದ 5 ಕಿ.ಮೀ ಒಳಗೆ ಪ್ರಾಥಮಿಕ ಆರೋಗ್ಯ ಕೇಂದ್ರ', 'Health', '2024-03-15', '2026-12-31', ['Primary Health Center%']);
    const fund = (rep, fund, fy, projLike, purpose, s, r) => db.prepare('INSERT INTO rep_funds (rep_id, fund, fiscal_year, project_id, purpose, sanctioned, released) VALUES (?,?,?,?,?,?,?)')
      .run(rep, fund, fy, projLike ? pid(projLike) || null : null, purpose, s, r);
    fund(r1, 'MLA Local Area Development Fund', 2026, 'Jayanagar 4th Block Drain%', 'Drain desilting top-up', 500000, 500000);
    fund(r1, 'MLA Local Area Development Fund', 2026, null, 'Bus shelters (not yet started)', 800000, 0);
    fund(r2, 'MPLADS', 2026, 'Primary Health Center%', 'PHC equipment', 1500000, 1200000);
  }
}

module.exports = { seedV3 };
