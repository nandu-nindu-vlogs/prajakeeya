/**
 * Constituency ("area") filter shared by the public pages.
 *   ?ac=<id>  one assembly constituency (MLA area)
 *   ?pc=<id>  one parliamentary constituency (MP area) = all its assembly constituencies
 * Returns null when no filter is asked for.
 */
function resolveArea(db, query) {
  const ac = parseInt(query.ac, 10);
  const pc = parseInt(query.pc, 10);
  if (ac) {
    const c = db.prepare("SELECT * FROM constituencies WHERE id=? AND type='AC'").get(ac);
    if (!c) return { wards: [], repConstituencies: [] };
    const wards = db.prepare('SELECT ward FROM constituency_wards WHERE ac_id=?').all(ac).map(r => r.ward);
    return { type: 'AC', constituency: c, wards, repConstituencies: [c.id, c.parent_id].filter(Boolean) };
  }
  if (pc) {
    const c = db.prepare("SELECT * FROM constituencies WHERE id=? AND type='PC'").get(pc);
    if (!c) return { wards: [], repConstituencies: [] };
    const acs = db.prepare("SELECT id FROM constituencies WHERE parent_id=?").all(pc).map(r => r.id);
    const wards = acs.length
      ? db.prepare(`SELECT ward FROM constituency_wards WHERE ac_id IN (${acs.map(() => '?').join(',')})`).all(...acs).map(r => r.ward)
      : [];
    return { type: 'PC', constituency: c, wards, repConstituencies: [pc, ...acs] };
  }
  return null;
}

/** SQL fragment " AND <col> IN (...)" plus its params; matches nothing when the area has no wards. */
function inList(col, values) {
  if (!values.length) return { sql: ' AND 0', params: [] };
  return { sql: ` AND ${col} IN (${values.map(() => '?').join(',')})`, params: values };
}

module.exports = { resolveArea, inList };
