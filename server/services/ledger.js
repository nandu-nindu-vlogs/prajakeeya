const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getDb } = require('../db/schema');
const { hmac } = require('./secrets');

const GENESIS = 'GENESIS_BLOCK_PRAJAKEEYA_000';
const ANCHOR_FILE = process.env.LEDGER_ANCHOR_FILE || path.join(__dirname, '..', 'anchors', 'anchors.jsonl');

function blockData(b) {
  return b.prev_hash + b.timestamp + (b.actor_id || '') + b.action_type + b.entity_type + (b.entity_id || '') + b.payload_json;
}

/**
 * Every block is hash-chained (SHA-256) AND signed with an HMAC whose key lives
 * outside the database. A person who can write to the DB can recompute hashes,
 * but cannot produce valid signatures without the key.
 */
function writeBlock({ actor_id, actor_email, action_type, entity_type, entity_id, payload }) {
  const db = getDb();

  const last = db.prepare('SELECT block_hash FROM ledger ORDER BY id DESC LIMIT 1').get();
  const prev_hash = last ? last.block_hash : GENESIS;

  const timestamp = new Date().toISOString();
  const payload_json = JSON.stringify(payload);
  const block = { prev_hash, timestamp, actor_id, action_type, entity_type, entity_id, payload_json };
  const block_hash = crypto.createHash('sha256').update(blockData(block)).digest('hex');
  const signature = hmac('LEDGER_HMAC_KEY', block_hash);

  db.prepare(
    `INSERT INTO ledger (block_hash, prev_hash, actor_id, actor_email, action_type, entity_type, entity_id, payload_json, timestamp, signature)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(block_hash, prev_hash, actor_id || null, actor_email || 'system', action_type, entity_type, entity_id || null, payload_json, timestamp, signature);

  return block_hash;
}

/** One-time migration: sign blocks written before signatures existed, but only if the chain is intact. */
function signLegacyBlocks() {
  const db = getDb();
  const unsigned = db.prepare('SELECT COUNT(*) c FROM ledger WHERE signature IS NULL').get().c;
  if (!unsigned) return 0;
  const check = verifyHashes();
  if (!check.valid) {
    console.error('[LEDGER] Not signing legacy blocks — chain is broken:', check.message);
    return 0;
  }
  const upd = db.prepare('UPDATE ledger SET signature=? WHERE id=?');
  const rows = db.prepare('SELECT id, block_hash FROM ledger WHERE signature IS NULL').all();
  db.transaction(() => rows.forEach(r => upd.run(hmac('LEDGER_HMAC_KEY', r.block_hash), r.id)))();
  console.log(`[LEDGER] Signed ${rows.length} legacy block(s)`);
  return rows.length;
}

function verifyHashes() {
  const db = getDb();
  const blocks = db.prepare('SELECT * FROM ledger ORDER BY id ASC').all();
  let prevHash = GENESIS;
  for (const block of blocks) {
    if (block.prev_hash !== prevHash) {
      return { valid: false, tampered_at: block.id, message: `Chain broken at block ${block.id}` };
    }
    const expected = crypto.createHash('sha256').update(blockData(block)).digest('hex');
    if (expected !== block.block_hash) {
      return { valid: false, tampered_at: block.id, message: `Hash mismatch at block ${block.id} — DATA TAMPERED` };
    }
    prevHash = block.block_hash;
  }
  return { valid: true, blocks };
}

function readAnchorFile() {
  try {
    return fs.readFileSync(ANCHOR_FILE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  } catch { return []; }
}

function verifyChain() {
  const h = verifyHashes();
  if (!h.valid) return h;
  const blocks = h.blocks;

  // 1. Signatures — a DB writer cannot forge these without LEDGER_HMAC_KEY
  for (const b of blocks) {
    if (!b.signature) {
      return { valid: false, tampered_at: b.id, message: `Block ${b.id} has no signature — inserted outside the application` };
    }
    if (b.signature !== hmac('LEDGER_HMAC_KEY', b.block_hash)) {
      return { valid: false, tampered_at: b.id, message: `Signature invalid at block ${b.id} — chain was rebuilt by someone without the signing key` };
    }
  }

  // 2. External anchors — published daily outside the database
  const byId = new Map(blocks.map(b => [b.id, b]));
  const anchors = readAnchorFile();
  for (const a of anchors) {
    const b = byId.get(a.block_id);
    if (!b || b.block_hash !== a.head_hash) {
      return {
        valid: false, tampered_at: a.block_id,
        message: `Anchor of ${a.anchor_date} does not match block ${a.block_id} — history before that date was rewritten`,
      };
    }
  }

  return {
    valid: true,
    total_blocks: blocks.length,
    anchors_checked: anchors.length,
    message: 'Chain intact — hashes, signatures and external anchors all match',
  };
}

/**
 * Publish today's head hash. It is written (a) to the DB, (b) to an append-only file
 * outside the DB, and (c) optionally POSTed to LEDGER_ANCHOR_WEBHOOK (e.g. a public
 * notice board, a newspaper's feed or a git repo). The public endpoint
 * /api/ledger/anchors lets anyone keep their own copy.
 */
async function anchorNow({ force = false } = {}) {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  if (!force) {
    const exists = db.prepare('SELECT id FROM ledger_anchors WHERE anchor_date=?').get(today);
    if (exists) return null;
  }
  const head = db.prepare('SELECT id, block_hash FROM ledger ORDER BY id DESC LIMIT 1').get();
  if (!head) return null;
  const count = db.prepare('SELECT COUNT(*) c FROM ledger').get().c;
  const anchor = {
    anchor_date: today, block_id: head.id, head_hash: head.block_hash, block_count: count,
    created_at: new Date().toISOString(),
  };
  anchor.signature = hmac('LEDGER_HMAC_KEY', `${anchor.anchor_date}|${anchor.block_id}|${anchor.head_hash}|${anchor.block_count}`);

  const published = ['file'];
  fs.mkdirSync(path.dirname(ANCHOR_FILE), { recursive: true });
  fs.appendFileSync(ANCHOR_FILE, JSON.stringify(anchor) + '\n');

  if (process.env.LEDGER_ANCHOR_WEBHOOK) {
    try {
      await fetch(process.env.LEDGER_ANCHOR_WEBHOOK, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(anchor),
      });
      published.push('webhook');
    } catch (e) {
      console.error('[LEDGER] Anchor webhook failed:', e.message);
    }
  }

  db.prepare(`INSERT INTO ledger_anchors (anchor_date, block_id, head_hash, block_count, signature, published_to)
              VALUES (?,?,?,?,?,?)`).run(today, head.id, head.block_hash, count, anchor.signature, published.join(','));
  console.log(`[LEDGER] Anchored block ${head.id} for ${today} (${published.join(', ')})`);
  return anchor;
}

module.exports = { writeBlock, verifyChain, signLegacyBlocks, anchorNow, readAnchorFile, ANCHOR_FILE };
