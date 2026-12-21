const { getDb } = require('../db/schema');

function checkAnomalies() {
  const db = getDb();
  const alerts = [];

  // 1. SLA breach — files stuck > sla_hours without update
  const breached = db.prepare(`
    SELECT f.id, f.title, f.sla_hours, f.created_at, f.status,
           u.email as citizen_email
    FROM files f JOIN users u ON u.id = f.citizen_id
    WHERE f.status IN ('submitted','under_review')
    AND (julianday('now') - julianday(f.created_at)) * 24 > f.sla_hours
  `).all();

  for (const f of breached) {
    const exists = db.prepare(
      `SELECT id FROM alerts WHERE type='sla_breach' AND entity_id=? AND entity_type='file' AND resolved=0`
    ).get(f.id);
    if (!exists) {
      db.prepare(
        `INSERT INTO alerts (type, severity, message, entity_type, entity_id) VALUES (?,?,?,?,?)`
      ).run('sla_breach', 'high', `File #${f.id} "${f.title}" has exceeded ${f.sla_hours}h SLA — status: ${f.status}`, 'file', f.id);
      alerts.push({ type: 'sla_breach', file_id: f.id });
    }
  }

  // 2. Sudden approval speed — officer approving files in < 5 minutes
  const fastApprovals = db.prepare(`
    SELECT a.actor_id, u.email, COUNT(*) as count
    FROM file_actions a JOIN users u ON u.id = a.actor_id
    WHERE a.action = 'approved'
    AND a.created_at >= datetime('now', '-1 hour')
    GROUP BY a.actor_id
    HAVING count >= 5
  `).all();

  for (const fa of fastApprovals) {
    const exists = db.prepare(
      `SELECT id FROM alerts WHERE type='rapid_approval' AND entity_id=? AND entity_type='user' AND resolved=0 AND created_at >= datetime('now','-1 hour')`
    ).get(fa.actor_id);
    if (!exists) {
      db.prepare(
        `INSERT INTO alerts (type, severity, message, entity_type, entity_id) VALUES (?,?,?,?,?)`
      ).run('rapid_approval', 'critical', `Officer ${fa.email} approved ${fa.count} files in the last hour — possible rubber-stamping`, 'user', fa.actor_id);
      alerts.push({ type: 'rapid_approval', actor_id: fa.actor_id });
    }
  }

  // 3. Vendor concentration — same vendor winning > 60% of tenders in a dept
  const vendorConc = db.prepare(`
    SELECT b.vendor_name, t.dept_id, COUNT(*) as wins,
           (SELECT COUNT(*) FROM tenders t2 WHERE t2.dept_id = t.dept_id AND t2.status = 'awarded') as total
    FROM bids b JOIN tenders t ON t.id = b.tender_id
    WHERE t.winner_bid_id = b.id
    GROUP BY b.vendor_name, t.dept_id
  `).all();

  for (const vc of vendorConc) {
    if (vc.total > 1 && (vc.wins / vc.total) > 0.6) {
      const exists = db.prepare(
        `SELECT id FROM alerts WHERE type='vendor_concentration' AND message LIKE ? AND resolved=0`
      ).get(`%${vc.vendor_name}%`);
      if (!exists) {
        db.prepare(
          `INSERT INTO alerts (type, severity, message, entity_type, entity_id) VALUES (?,?,?,?,?)`
        ).run('vendor_concentration', 'high', `Vendor "${vc.vendor_name}" has won ${vc.wins}/${vc.total} tenders in dept #${vc.dept_id} (${Math.round(vc.wins/vc.total*100)}%) — investigate`, 'department', vc.dept_id);
        alerts.push({ type: 'vendor_concentration', vendor: vc.vendor_name });
      }
    }
  }

  // 4. Budget overspend warning
  const budgets = db.prepare(`
    SELECT b.*, d.name as dept_name FROM budget_entries b JOIN departments d ON d.id = b.dept_id
    WHERE b.spent / b.allocated > 0.85
  `).all();

  for (const bg of budgets) {
    const exists = db.prepare(
      `SELECT id FROM alerts WHERE type='budget_warning' AND entity_id=? AND entity_type='department' AND resolved=0`
    ).get(bg.dept_id);
    if (!exists) {
      const pct = Math.round(bg.spent / bg.allocated * 100);
      db.prepare(
        `INSERT INTO alerts (type, severity, message, entity_type, entity_id) VALUES (?,?,?,?,?)`
      ).run('budget_warning', pct >= 95 ? 'critical' : 'high', `${bg.dept_name} has consumed ${pct}% of annual budget — immediate review required`, 'department', bg.dept_id);
      alerts.push({ type: 'budget_warning', dept: bg.dept_name });
    }
  }

  // 5. Procurement red flags (Open Contracting Partnership red-flag guide)
  const raise = (type, severity, message, entity_type, entity_id) => {
    const exists = db.prepare(`SELECT id FROM alerts WHERE type=? AND entity_type=? AND entity_id=? AND resolved=0`)
      .get(type, entity_type, entity_id);
    if (exists) return;
    db.prepare(`INSERT INTO alerts (type, severity, message, entity_type, entity_id) VALUES (?,?,?,?,?)`)
      .run(type, severity, message, entity_type, entity_id);
    alerts.push({ type, entity_type, entity_id });
  };
  for (const f of procurementRedFlags()) raise(f.type, f.severity, f.message, 'tender', f.tender_id);

  // 6. Beneficial ownership conflicts on tenders still being decided or recently awarded
  const { tenderFlags } = require('./ownership');
  for (const t of db.prepare("SELECT id, title FROM tenders WHERE status IN ('open','closed','awarded')").all()) {
    for (const f of tenderFlags(t.id)) {
      if (f.type === 'officer_link') {
        raise('ownership_conflict', 'critical', `Tender #${t.id}: bidder ${f.vendor_name} is owned by ${f.owner}, who matches official ${f.official}`, 'tender', t.id);
      } else if (f.type === 'shared_owner') {
        raise('ownership_shared', 'critical', `Tender #${t.id}: ${f.vendors.join(' and ')} share the owner ${f.owner} — possible collusion`, 'tender', t.id);
      }
    }
  }

  return alerts;
}

const THRESHOLDS = [1000000, 5000000, 10000000, 50000000]; // Rs 10 lakh, 50 lakh, 1 crore, 5 crore

/** Returns a list of red flags across all tenders (also used by the red-flags API). */
function procurementRedFlags() {
  const db = getDb();
  const flags = [];
  const tenders = db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM bids b WHERE b.tender_id=t.id) AS bid_count,
      (SELECT amount FROM bids b WHERE b.id=t.winner_bid_id) AS winning_amount FROM tenders t`).all();
  const now = new Date();

  for (const t of tenders) {
    const decided = t.status !== 'open' || new Date(t.deadline) < now;
    if (decided && t.bid_count === 1) {
      flags.push({ type: 'single_bidder', severity: 'high', tender_id: t.id,
        message: `Tender #${t.id} "${t.title}" received only one bid` });
    }
    const windowDays = (new Date(t.deadline) - new Date(t.created_at)) / 86400000;
    if (windowDays >= 0 && windowDays < 7) {
      flags.push({ type: 'short_bid_window', severity: 'medium', tender_id: t.id,
        message: `Tender #${t.id} "${t.title}" gave bidders only ${Math.max(0, Math.round(windowDays))} day(s)` });
    }
    const value = t.winning_amount || t.budget;
    for (const th of THRESHOLDS) {
      if (value < th && value >= th * 0.97) {
        flags.push({ type: 'near_threshold', severity: 'medium', tender_id: t.id,
          message: `Tender #${t.id} value ₹${Math.round(value).toLocaleString('en-IN')} sits just under the ₹${th.toLocaleString('en-IN')} approval threshold` });
      }
    }
  }

  // Repeated losing bidders: the same vendor loses to the same winner on 2+ tenders (cover bidding)
  const pairs = db.prepare(`
    SELECT l.vendor_name AS loser, w.vendor_name AS winner, COUNT(*) AS times, GROUP_CONCAT(t.id) AS tender_ids
    FROM tenders t
    JOIN bids w ON w.id = t.winner_bid_id
    JOIN bids l ON l.tender_id = t.id AND l.id != w.id
    GROUP BY l.vendor_name, w.vendor_name
    HAVING COUNT(*) >= 2
  `).all();
  for (const p of pairs) {
    const ids = p.tender_ids.split(',').map(Number);
    flags.push({ type: 'repeated_loser', severity: 'high', tender_id: ids[ids.length - 1], tender_ids: ids,
      message: `${p.loser} lost to ${p.winner} on ${p.times} tenders (#${ids.join(', #')}) — possible cover bidding` });
  }
  return flags;
}

module.exports = { checkAnomalies, procurementRedFlags };
