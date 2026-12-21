/**
 * Beneficial ownership checks. Contractors declare the real people who own or
 * control them. For each tender we flag:
 *   - officer_link:   an owner matches a government officer/admin (by ID number or name)
 *   - shared_owner:   the same person owns two or more bidders on one tender
 *   - undeclared:     a bidder has declared no owners at all
 */
const { getDb } = require('../db/schema');

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9ಀ-೿]/g, '');

function ownersOf(db, contractorId) {
  return db.prepare('SELECT * FROM beneficial_owners WHERE contractor_id=?').all(contractorId);
}

function officialsIndex(db) {
  const officials = db.prepare("SELECT id, name, aadhaar_id, role FROM users WHERE role IN ('officer','admin','auditor')").all();
  const byId = new Map(), byName = new Map();
  for (const o of officials) {
    if (o.aadhaar_id) byId.set(norm(o.aadhaar_id), o);
    byName.set(norm(o.name), o);
  }
  return { byId, byName };
}

function matchOfficial(idx, owner) {
  return (owner.id_number && idx.byId.get(norm(owner.id_number))) || idx.byName.get(norm(owner.owner_name)) || null;
}

function contractorFlags(contractorId) {
  const db = getDb();
  const idx = officialsIndex(db);
  const owners = ownersOf(db, contractorId);
  const flags = [];
  if (!owners.length) flags.push({ type: 'undeclared', contractor_id: contractorId });
  for (const o of owners) {
    const off = matchOfficial(idx, o);
    if (off) flags.push({ type: 'officer_link', contractor_id: contractorId, owner: o.owner_name, official: off.name, official_role: off.role });
  }
  return flags;
}

function tenderFlags(tenderId) {
  const db = getDb();
  const bidders = db.prepare('SELECT DISTINCT contractor_id, vendor_name FROM bids WHERE tender_id=? AND contractor_id IS NOT NULL').all(tenderId);
  const flags = [];
  const seen = new Map();
  for (const b of bidders) {
    for (const f of contractorFlags(b.contractor_id)) flags.push({ ...f, vendor_name: b.vendor_name, tender_id: tenderId });
    for (const o of ownersOf(db, b.contractor_id)) {
      const key = o.id_number ? 'id:' + norm(o.id_number) : 'name:' + norm(o.owner_name);
      if (seen.has(key) && seen.get(key).contractor_id !== b.contractor_id) {
        flags.push({ type: 'shared_owner', tender_id: tenderId, owner: o.owner_name,
          vendors: [seen.get(key).vendor_name, b.vendor_name] });
      } else seen.set(key, { contractor_id: b.contractor_id, vendor_name: b.vendor_name });
    }
  }
  return flags;
}

module.exports = { contractorFlags, tenderFlags };
