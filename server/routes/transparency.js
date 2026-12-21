/**
 * Transparency features:
 *   - Social audit mode (ward-level public lists that citizens confirm or dispute)
 *   - Open Contracting Data Standard (OCDS 1.1) export
 *   - Procurement red flags
 *   - Public budget tracker (department and ward, with project map data)
 *   - Participatory budgeting
 *   - Representative promise tracker
 *   - Public ledger anchors
 */
const express = require('express');
const wrap = require('../middleware/wrap');
const { resolveArea, inList } = require('../services/area');
const { getDb } = require('../db/schema');
const { authenticate, authorize, optionalAuth } = require('../middleware/auth');
const { writeBlock, readAnchorFile, anchorNow } = require('../services/ledger');
const { procurementRedFlags } = require('../services/anomaly');

const router = express.Router();
const DISPUTE_ALERT_THRESHOLD = 2;

// ── Social audits ────────────────────────────────────────────────────────────
router.get('/wards', wrap((req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT ward FROM projects WHERE ward IS NOT NULL UNION SELECT ward FROM beneficiaries WHERE ward IS NOT NULL
    UNION SELECT ward FROM users WHERE ward IS NOT NULL UNION SELECT ward FROM constituency_wards ORDER BY ward`).all();
  const area = resolveArea(db, req.query);
  res.json(rows.map(r => r.ward).filter(w => !area || area.wards.includes(w)));
}));

router.get('/social-audits', wrap((req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT a.*,
      (SELECT COUNT(*) FROM social_audit_items i WHERE i.audit_id=a.id) AS item_count,
      (SELECT COUNT(*) FROM social_audit_responses r JOIN social_audit_items i ON i.id=r.item_id WHERE i.audit_id=a.id AND r.verdict='dispute') AS disputes,
      (SELECT COUNT(*) FROM social_audit_responses r JOIN social_audit_items i ON i.id=r.item_id WHERE i.audit_id=a.id AND r.verdict='confirm') AS confirms
    FROM social_audits a ORDER BY a.id DESC`).all();
  const area = resolveArea(db, req.query);
  res.json(area ? rows.filter(r => area.wards.includes(r.ward)) : rows);
}));

router.get('/social-audits/:id', optionalAuth, wrap((req, res) => {
  const db = getDb();
  const audit = db.prepare('SELECT * FROM social_audits WHERE id=?').get(req.params.id);
  if (!audit) return res.status(404).json({ error: 'Not found' });
  const items = db.prepare(`SELECT i.*,
      (SELECT COUNT(*) FROM social_audit_responses r WHERE r.item_id=i.id AND r.verdict='confirm') AS confirms,
      (SELECT COUNT(*) FROM social_audit_responses r WHERE r.item_id=i.id AND r.verdict='dispute') AS disputes
    FROM social_audit_items i WHERE i.audit_id=? ORDER BY i.item_type, i.id`).all(audit.id);
  const comments = db.prepare(`SELECT r.item_id, r.verdict, r.comment, r.created_at FROM social_audit_responses r
    JOIN social_audit_items i ON i.id=r.item_id WHERE i.audit_id=? AND r.comment IS NOT NULL AND r.comment != '' ORDER BY r.id DESC`).all(audit.id);
  let mine = {};
  if (req.user) {
    db.prepare(`SELECT r.item_id, r.verdict FROM social_audit_responses r JOIN social_audit_items i ON i.id=r.item_id
      WHERE i.audit_id=? AND r.citizen_id=?`).all(audit.id, req.user.id).forEach(r => { mine[r.item_id] = r.verdict; });
  }
  res.json({ ...audit, items: items.map(i => ({ ...i, my_verdict: mine[i.id] || null, comments: comments.filter(c => c.item_id === i.id) })) });
}));

router.post('/social-audits', authenticate, authorize('admin', 'officer'), wrap((req, res) => {
  const { ward, title, closes_on } = req.body;
  if (!ward) return res.status(400).json({ error: 'ward required' });
  const db = getDb();
  const r = db.prepare('INSERT INTO social_audits (ward, title, closes_on, created_by) VALUES (?,?,?,?)')
    .run(ward, title || `Social audit — ${ward}`, closes_on || null, req.user.id);
  const id = r.lastInsertRowid;
  const ins = db.prepare('INSERT INTO social_audit_items (audit_id, item_type, ref_id, label, amount) VALUES (?,?,?,?,?)');
  let n = 0;
  db.prepare('SELECT * FROM projects WHERE ward=?').all(ward).forEach(p => {
    ins.run(id, 'work', p.id, `${p.title} — ${p.completion_pct}% complete (${p.status})`, p.budget); n++;
  });
  db.prepare(`SELECT po.*, p.title AS project_title FROM purchase_orders po JOIN projects p ON p.id=po.project_id
    WHERE p.ward=? AND po.status IN ('matched','paid')`).all(ward).forEach(po => {
    ins.run(id, 'payment', po.id, `Payment to ${po.vendor_name} for ${po.project_title}`, po.amount); n++;
  });
  db.prepare("SELECT * FROM beneficiaries WHERE ward=? AND status IN ('approved','verified')").all(ward).forEach(b => {
    ins.run(id, 'beneficiary', b.id, `${b.name} — ${b.scheme}`, b.amount); n++;
  });
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'SOCIAL_AUDIT_OPEN', entity_type: 'social_audit',
    entity_id: id, payload: { ward, items: n } });
  res.status(201).json({ id, items: n });
}));

router.post('/social-audits/items/:itemId/respond', authenticate, authorize('citizen'), wrap((req, res) => {
  const { verdict, comment } = req.body;
  if (!['confirm', 'dispute'].includes(verdict)) return res.status(400).json({ error: 'verdict must be confirm or dispute' });
  if (verdict === 'dispute' && (!comment || comment.trim().length < 5)) return res.status(400).json({ error: 'Say what is wrong with this line' });
  const db = getDb();
  const item = db.prepare(`SELECT i.*, a.status AS audit_status, a.ward FROM social_audit_items i JOIN social_audits a ON a.id=i.audit_id WHERE i.id=?`).get(req.params.itemId);
  if (!item) return res.status(404).json({ error: 'Not found' });
  if (item.audit_status !== 'open') return res.status(400).json({ error: 'This social audit is closed' });
  db.prepare(`INSERT INTO social_audit_responses (item_id, citizen_id, verdict, comment) VALUES (?,?,?,?)
    ON CONFLICT(item_id, citizen_id) DO UPDATE SET verdict=excluded.verdict, comment=excluded.comment, created_at=CURRENT_TIMESTAMP`)
    .run(item.id, req.user.id, verdict, comment || null);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'SOCIAL_AUDIT_' + verdict.toUpperCase(),
    entity_type: 'social_audit', entity_id: item.audit_id, payload: { item_id: item.id, item_type: item.item_type } });
  const disputes = db.prepare("SELECT COUNT(*) c FROM social_audit_responses WHERE item_id=? AND verdict='dispute'").get(item.id).c;
  if (disputes >= DISPUTE_ALERT_THRESHOLD) {
    const exists = db.prepare(`SELECT id FROM alerts WHERE type='social_audit_dispute' AND entity_type='social_audit_item' AND entity_id=? AND resolved=0`).get(item.id);
    if (!exists) {
      db.prepare(`INSERT INTO alerts (type,severity,message,entity_type,entity_id) VALUES (?,?,?,?,?)`)
        .run('social_audit_dispute', 'high', `${disputes} residents of ${item.ward} dispute: "${item.label}"`, 'social_audit_item', item.id);
    }
  }
  res.json({ success: true });
}));

router.patch('/social-audits/:id/close', authenticate, authorize('admin', 'officer'), wrap((req, res) => {
  getDb().prepare("UPDATE social_audits SET status='closed' WHERE id=?").run(req.params.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'SOCIAL_AUDIT_CLOSE', entity_type: 'social_audit',
    entity_id: Number(req.params.id), payload: {} });
  res.json({ success: true });
}));

// ── Open Contracting Data Standard export ───────────────────────────────────
const OCID_PREFIX = process.env.OCID_PREFIX || 'ocds-prjk01';

function ocdsPackage(db, baseUrl) {
  const tenders = db.prepare(`SELECT t.*, d.name AS dept_name FROM tenders t LEFT JOIN departments d ON d.id=t.dept_id ORDER BY t.id`).all();
  const releases = tenders.map(t => {
    const bids = db.prepare('SELECT * FROM bids WHERE tender_id=? ORDER BY id').all(t.id);
    const visible = bids.filter(b => !b.sealed);
    const winner = bids.find(b => b.id === t.winner_bid_id);
    const pos = db.prepare(`SELECT po.*, i.invoice_number, i.amount AS inv_amount, i.status AS inv_status, i.submitted_at
      FROM purchase_orders po LEFT JOIN invoices i ON i.po_id=po.id WHERE po.tender_id=?`).all(t.id);
    const project = db.prepare('SELECT * FROM projects WHERE tender_id=?').get(t.id);
    const partyId = name => 'IN-VENDOR-' + String(name).toUpperCase().replace(/[^A-Z0-9]+/g, '-');
    const tags = ['tender'];
    if (winner) tags.push('award');
    if (pos.length) tags.push('contract');
    if (pos.some(p => ['matched', 'paid'].includes(p.status))) tags.push('implementation');

    const parties = [{ id: 'IN-KA-DEPT-' + t.dept_id, name: t.dept_name, roles: ['buyer', 'procuringEntity'] }];
    for (const b of bids) {
      parties.push({ id: partyId(b.vendor_name), name: b.vendor_name, roles: b.id === t.winner_bid_id ? ['tenderer', 'supplier'] : ['tenderer'] });
    }
    return {
      ocid: `${OCID_PREFIX}-${t.id}`,
      id: `${OCID_PREFIX}-${t.id}-${(t.awarded_at || t.created_at || '').slice(0, 10)}`,
      date: new Date(t.awarded_at || t.created_at).toISOString(),
      tag: tags,
      initiationType: 'tender',
      language: 'en',
      parties,
      buyer: { id: 'IN-KA-DEPT-' + t.dept_id, name: t.dept_name },
      tender: {
        id: `TENDER-${t.id}`, title: t.title, description: t.description,
        status: t.status === 'open' ? 'active' : t.status === 'cancelled' ? 'cancelled' : 'complete',
        procurementMethod: 'open',
        mainProcurementCategory: /water|meter|equipment/i.test(t.category || '') ? 'goods' : 'works',
        value: { amount: t.budget, currency: 'INR' },
        tenderPeriod: { startDate: new Date(t.created_at).toISOString(), endDate: new Date(t.deadline).toISOString() },
        awardCriteria: 'ratedCriteria',
        awardCriteriaDetails: t.criteria_json,
        numberOfTenderers: bids.length,
        tenderers: bids.map(b => ({ id: partyId(b.vendor_name), name: b.vendor_name })),
      },
      bids: {
        details: visible.map(b => ({
          id: `BID-${b.id}`, date: new Date(b.submitted_at).toISOString(), status: b.id === t.winner_bid_id ? 'valid' : 'valid',
          tenderers: [{ id: partyId(b.vendor_name), name: b.vendor_name }],
          value: { amount: b.amount, currency: 'INR' },
        })),
      },
      awards: winner ? [{
        id: `AWARD-${t.id}`, title: t.title, status: 'active', date: t.awarded_at ? new Date(t.awarded_at).toISOString() : undefined,
        value: { amount: winner.amount, currency: 'INR' },
        suppliers: [{ id: partyId(winner.vendor_name), name: winner.vendor_name }],
      }] : [],
      contracts: pos.map(po => ({
        id: `PO-${po.id}`, awardID: `AWARD-${t.id}`, title: po.description, status: ['matched', 'paid'].includes(po.status) ? 'terminated' : 'active',
        value: { amount: po.amount, currency: 'INR' },
        implementation: {
          transactions: po.invoice_number && po.inv_status !== 'rejected' ? [{
            id: po.invoice_number, source: baseUrl + '/api/ledger/public', date: po.submitted_at ? new Date(po.submitted_at).toISOString() : undefined,
            value: { amount: po.inv_amount, currency: 'INR' },
            payer: { id: 'IN-KA-DEPT-' + t.dept_id, name: t.dept_name },
            payee: { id: partyId(po.vendor_name), name: po.vendor_name },
          }] : [],
        },
      })),
      planning: project ? { project: project.title, projectID: `PRJ-${project.id}` } : undefined,
    };
  });
  return {
    uri: baseUrl + '/api/open-data/ocds',
    version: '1.1',
    publishedDate: new Date().toISOString(),
    publisher: { name: 'Prajakeeya — Government of Karnataka (demo)' },
    license: 'https://creativecommons.org/licenses/by/4.0/',
    publicationPolicy: baseUrl + '/public',
    releases,
  };
}

router.get('/open-data/ocds', wrap((req, res) => {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const pkg = ocdsPackage(getDb(), baseUrl);
  if (req.query.download) res.setHeader('Content-Disposition', 'attachment; filename="prajakeeya-ocds.json"');
  res.json(pkg);
}));

router.get('/open-data/ocds.csv', wrap((req, res) => {
  const pkg = ocdsPackage(getDb(), `${req.protocol}://${req.get('host')}`);
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['ocid', 'title', 'buyer', 'status', 'budget_inr', 'tenderers', 'tender_start', 'tender_end', 'supplier', 'award_inr', 'paid_inr'].join(',')];
  for (const r of pkg.releases) {
    const paid = r.contracts.flatMap(c => c.implementation.transactions).reduce((s, t) => s + (t.value.amount || 0), 0);
    lines.push([r.ocid, r.tender.title, r.buyer.name, r.tender.status, r.tender.value.amount, r.tender.numberOfTenderers,
      r.tender.tenderPeriod.startDate, r.tender.tenderPeriod.endDate, r.awards[0]?.suppliers[0]?.name || '',
      r.awards[0]?.value.amount || '', paid].map(esc).join(','));
  }
  res.setHeader('Content-Disposition', 'attachment; filename="prajakeeya-contracts.csv"');
  res.type('text/csv').send(lines.join('\n'));
}));

// ── Procurement red flags (public) ──────────────────────────────────────────
router.get('/red-flags', wrap((req, res) => {
  const db = getDb();
  const flags = procurementRedFlags();
  const titles = Object.fromEntries(db.prepare('SELECT id, title FROM tenders').all().map(t => [t.id, t.title]));
  res.json(flags.map(f => ({ ...f, tender_title: titles[f.tender_id] })));
}));

// ── Public budget tracker ───────────────────────────────────────────────────
router.get('/budget-tracker', wrap((req, res) => {
  const db = getDb();
  const year = parseInt(req.query.year, 10) || 2026;
  const area = resolveArea(db, req.query);
  const wf = area ? inList('ward', area.wards) : { sql: '', params: [] };
  const pf = area ? inList('p.ward', area.wards) : { sql: '', params: [] };
  const rf = area ? inList('r.constituency_id', area.repConstituencies) : { sql: '', params: [] };
  const departments = db.prepare(`SELECT d.id, d.name, d.name_kn, b.allocated, b.spent,
      (b.allocated - b.spent) AS remaining,
      (SELECT COUNT(*) FROM projects p WHERE p.dept_id=d.id) AS projects
    FROM departments d LEFT JOIN budget_entries b ON b.dept_id=d.id AND b.fiscal_year=?
    ORDER BY d.id`).all(year);
  const wards = db.prepare(`SELECT ward, COUNT(*) AS projects, SUM(budget) AS sanctioned, SUM(actual_cost) AS spent,
      SUM(budget) - SUM(actual_cost) AS remaining,
      SUM(CASE WHEN status='delayed' THEN 1 ELSE 0 END) AS delayed
    FROM projects WHERE is_public=1 AND ward IS NOT NULL${wf.sql} GROUP BY ward ORDER BY sanctioned DESC`).all(...wf.params);
  const projects = db.prepare(`SELECT p.id, p.title, p.ward, p.status, p.budget, p.actual_cost, p.completion_pct, p.lat, p.lng,
      p.location, d.name AS dept_name, d.name_kn AS dept_name_kn
    FROM projects p LEFT JOIN departments d ON d.id=p.dept_id WHERE p.is_public=1${pf.sql}`).all(...pf.params);
  const repFunds = db.prepare(`SELECT r.name, r.name_kn, r.constituency, f.fund, SUM(f.sanctioned) sanctioned, SUM(f.released) released
    FROM rep_funds f JOIN representatives r ON r.id=f.rep_id WHERE f.fiscal_year=?${rf.sql} GROUP BY r.id, f.fund`).all(year, ...rf.params);
  const totals = departments.reduce((t, d) => ({ allocated: t.allocated + (d.allocated || 0), spent: t.spent + (d.spent || 0) }), { allocated: 0, spent: 0 });
  res.json({ year, totals: { ...totals, remaining: totals.allocated - totals.spent }, departments, wards, projects, repFunds });
}));

// ── Participatory budgeting ─────────────────────────────────────────────────
router.get('/pb/cycles', wrap((req, res) => {
  const db = getDb();
  res.json(db.prepare(`SELECT c.*, d.name AS dept_name,
      (SELECT COUNT(*) FROM pb_proposals p WHERE p.cycle_id=c.id) AS proposals,
      (SELECT COUNT(*) FROM pb_votes v WHERE v.cycle_id=c.id) AS votes
    FROM pb_cycles c LEFT JOIN departments d ON d.id=c.dept_id ORDER BY c.id DESC`).all()
    .filter(c => { const area = resolveArea(db, req.query); return !area || area.wards.includes(c.ward); }));
}));

router.get('/pb/cycles/:id', optionalAuth, wrap((req, res) => {
  const db = getDb();
  const c = db.prepare('SELECT * FROM pb_cycles WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const proposals = db.prepare(`SELECT p.*, u.name AS citizen_name,
      (SELECT COUNT(*) FROM pb_votes v WHERE v.proposal_id=p.id) AS votes
    FROM pb_proposals p LEFT JOIN users u ON u.id=p.citizen_id WHERE p.cycle_id=? ORDER BY votes DESC, p.id`).all(c.id);
  let myVotes = [];
  if (req.user) myVotes = db.prepare('SELECT proposal_id FROM pb_votes WHERE cycle_id=? AND citizen_id=?').all(c.id, req.user.id).map(v => v.proposal_id);
  res.json({ ...c, proposals, my_votes: myVotes });
}));

router.post('/pb/cycles', authenticate, authorize('admin'), wrap((req, res) => {
  const { ward, title, total_amount, votes_per_citizen, dept_id } = req.body;
  if (!ward || !title || !(total_amount > 0)) return res.status(400).json({ error: 'ward, title and total_amount required' });
  const r = getDb().prepare('INSERT INTO pb_cycles (ward, title, total_amount, votes_per_citizen, dept_id, created_by) VALUES (?,?,?,?,?,?)')
    .run(ward, title, total_amount, votes_per_citizen || 3, dept_id || 2, req.user.id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'PB_CYCLE_OPEN', entity_type: 'pb_cycle',
    entity_id: r.lastInsertRowid, payload: { ward, total_amount } });
  res.status(201).json({ id: r.lastInsertRowid });
}));

router.post('/pb/cycles/:id/proposals', authenticate, authorize('citizen'), wrap((req, res) => {
  const { title, description, cost } = req.body;
  const db = getDb();
  const c = db.prepare('SELECT * FROM pb_cycles WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  if (c.status !== 'proposals') return res.status(400).json({ error: 'This cycle is not accepting proposals' });
  if (!title || !(parseFloat(cost) > 0)) return res.status(400).json({ error: 'title and cost required' });
  if (parseFloat(cost) > c.total_amount) return res.status(400).json({ error: 'Cost is more than the whole ward budget' });
  const r = db.prepare('INSERT INTO pb_proposals (cycle_id, citizen_id, title, description, cost) VALUES (?,?,?,?,?)')
    .run(c.id, req.user.id, title, description || '', parseFloat(cost));
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'PB_PROPOSAL', entity_type: 'pb_cycle',
    entity_id: c.id, payload: { proposal_id: r.lastInsertRowid, title, cost } });
  res.status(201).json({ id: r.lastInsertRowid });
}));

router.post('/pb/proposals/:id/vote', authenticate, authorize('citizen'), wrap((req, res) => {
  const db = getDb();
  const p = db.prepare('SELECT p.*, c.status AS cycle_status, c.votes_per_citizen, c.ward FROM pb_proposals p JOIN pb_cycles c ON c.id=p.cycle_id WHERE p.id=?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  if (p.cycle_status !== 'voting') return res.status(400).json({ error: 'Voting is not open' });
  const me = db.prepare('SELECT ward FROM users WHERE id=?').get(req.user.id);
  if (me.ward && me.ward !== p.ward) return res.status(403).json({ error: `Only residents of ${p.ward} can vote in this cycle` });
  const used = db.prepare('SELECT COUNT(*) c FROM pb_votes WHERE cycle_id=? AND citizen_id=?').get(p.cycle_id, req.user.id).c;
  const existing = db.prepare('SELECT id FROM pb_votes WHERE proposal_id=? AND citizen_id=?').get(p.id, req.user.id);
  if (existing) {
    db.prepare('DELETE FROM pb_votes WHERE id=?').run(existing.id);
    return res.json({ success: true, voted: false });
  }
  if (used >= p.votes_per_citizen) return res.status(400).json({ error: `You have used all ${p.votes_per_citizen} votes` });
  db.prepare('INSERT INTO pb_votes (proposal_id, cycle_id, citizen_id) VALUES (?,?,?)').run(p.id, p.cycle_id, req.user.id);
  res.json({ success: true, voted: true });
}));

router.patch('/pb/cycles/:id/advance', authenticate, authorize('admin'), wrap((req, res) => {
  const db = getDb();
  const c = db.prepare('SELECT * FROM pb_cycles WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  if (c.status === 'proposals') {
    db.prepare("UPDATE pb_cycles SET status='voting' WHERE id=?").run(c.id);
    writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'PB_VOTING_OPEN', entity_type: 'pb_cycle', entity_id: c.id, payload: {} });
    return res.json({ status: 'voting' });
  }
  if (c.status !== 'voting') return res.status(400).json({ error: 'Cycle already closed' });

  // Close: fund proposals in order of votes until the money runs out; winners become tracked projects
  const proposals = db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM pb_votes v WHERE v.proposal_id=p.id) AS votes
    FROM pb_proposals p WHERE p.cycle_id=? ORDER BY votes DESC, cost ASC`).all(c.id);
  let left = c.total_amount;
  const selected = [];
  db.transaction(() => {
    for (const p of proposals) {
      if (p.votes > 0 && p.cost <= left) {
        left -= p.cost;
        const pr = db.prepare(`INSERT INTO projects (title, description, dept_id, budget, status, completion_pct, ward, location, category, is_public, source)
          VALUES (?,?,?,?, 'planning', 0, ?, ?, 'Participatory Budget', 1, 'participatory_budget')`)
          .run(p.title, `${p.description || ''} (Chosen by ${p.votes} resident votes in "${c.title}")`, c.dept_id, p.cost, c.ward, c.ward);
        db.prepare("UPDATE pb_proposals SET status='selected', project_id=? WHERE id=?").run(pr.lastInsertRowid, p.id);
        selected.push({ proposal_id: p.id, project_id: pr.lastInsertRowid, votes: p.votes, cost: p.cost });
      } else {
        db.prepare("UPDATE pb_proposals SET status='not_selected' WHERE id=?").run(p.id);
      }
    }
    db.prepare("UPDATE pb_cycles SET status='closed', closed_at=CURRENT_TIMESTAMP WHERE id=?").run(c.id);
  })();
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'PB_RESULTS', entity_type: 'pb_cycle',
    entity_id: c.id, payload: { selected, unallocated: left } });
  res.json({ status: 'closed', selected, unallocated: left });
}));

// ── Representative promise tracker ──────────────────────────────────────────
function promiseStatus(projects, targetDate) {
  if (!projects.length) {
    return targetDate && targetDate < new Date().toISOString().slice(0, 10) ? 'broken' : 'not_started';
  }
  if (projects.every(p => p.status === 'completed')) return 'fulfilled';
  if (projects.some(p => p.status === 'delayed')) return 'delayed';
  if (projects.some(p => ['ongoing', 'completed'].includes(p.status))) return 'in_progress';
  return 'not_started';
}

router.get('/promises', wrap((req, res) => {
  const db = getDb();
  const area = resolveArea(db, req.query);
  let reps = db.prepare('SELECT * FROM representatives ORDER BY id').all();
  // With an area: that area's MLA and MP. Without: everyone with a promise or fund on record.
  reps = area ? reps.filter(r => area.repConstituencies.includes(r.constituency_id))
    : reps.filter(r => db.prepare('SELECT 1 FROM promises WHERE rep_id=? UNION SELECT 1 FROM rep_funds WHERE rep_id=?').get(r.id, r.id));
  res.json(reps.map(r => {
    const promises = db.prepare('SELECT * FROM promises WHERE rep_id=? ORDER BY made_on').all(r.id).map(p => {
      const projects = db.prepare(`SELECT pr.id, pr.title, pr.status, pr.completion_pct, pr.budget, pr.actual_cost FROM promise_projects pp
        JOIN projects pr ON pr.id=pp.project_id WHERE pp.promise_id=?`).all(p.id);
      return { ...p, projects, status: promiseStatus(projects, p.target_date) };
    });
    const funds = db.prepare(`SELECT f.*, pr.title AS project_title, pr.status AS project_status FROM rep_funds f
      LEFT JOIN projects pr ON pr.id=f.project_id WHERE f.rep_id=? ORDER BY f.fiscal_year DESC`).all(r.id);
    const counts = promises.reduce((c, p) => ({ ...c, [p.status]: (c[p.status] || 0) + 1 }), {});
    return {
      ...r, promises, funds, counts,
      fund_sanctioned: funds.reduce((s, f) => s + f.sanctioned, 0),
      fund_released: funds.reduce((s, f) => s + f.released, 0),
    };
  }));
}));

router.post('/promises', authenticate, authorize('admin'), wrap((req, res) => {
  const { rep_id, text, text_kn, category, made_on, target_date, source, project_ids } = req.body;
  if (!rep_id || !text) return res.status(400).json({ error: 'rep_id and text required' });
  const db = getDb();
  const r = db.prepare('INSERT INTO promises (rep_id, text, text_kn, category, made_on, target_date, source) VALUES (?,?,?,?,?,?,?)')
    .run(rep_id, text, text_kn || null, category || null, made_on || null, target_date || null, source || null);
  (project_ids || []).forEach(pid => db.prepare('INSERT OR IGNORE INTO promise_projects (promise_id, project_id) VALUES (?,?)').run(r.lastInsertRowid, pid));
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'PROMISE_RECORDED', entity_type: 'promise',
    entity_id: r.lastInsertRowid, payload: { rep_id, text } });
  res.status(201).json({ id: r.lastInsertRowid });
}));

router.post('/promises/:id/link', authenticate, authorize('admin'), wrap((req, res) => {
  const { project_id } = req.body;
  getDb().prepare('INSERT OR IGNORE INTO promise_projects (promise_id, project_id) VALUES (?,?)').run(req.params.id, project_id);
  writeBlock({ actor_id: req.user.id, actor_email: req.user.email, action_type: 'PROMISE_LINKED', entity_type: 'promise',
    entity_id: Number(req.params.id), payload: { project_id } });
  res.json({ success: true });
}));

// ── Ledger anchors (public) ─────────────────────────────────────────────────
router.get('/ledger-anchors', wrap((req, res) => {
  res.json({ anchors: readAnchorFile().reverse() });
}));

router.post('/ledger-anchors', authenticate, authorize('admin', 'auditor'), wrap(async (req, res) => {
  const a = await anchorNow({ force: true });
  res.json(a || { message: 'Nothing to anchor' });
}));

module.exports = router;
