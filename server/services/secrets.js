/**
 * Secrets that must NOT live in the SQLite database.
 *
 * Each key is read from an environment variable first. If it is not set, a
 * random key is generated once and stored in server/keys/<name>.key (git-ignored).
 * Someone who can only write to the database therefore cannot:
 *   - read sealed bid amounts      (BID_SEAL_KEY)
 *   - forge ledger signatures      (LEDGER_HMAC_KEY)
 *   - read whistleblower tips      (WHISTLE_KEY)
 *
 * In production set all three as environment variables (or load them from a
 * key management service) so they survive redeploys and stay off the disk.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KEY_DIR = process.env.KEY_DIR || path.join(__dirname, '..', 'keys');
const cache = {};

function getKey(name) {
  if (cache[name]) return cache[name];
  const fromEnv = process.env[name];
  if (fromEnv) {
    cache[name] = crypto.createHash('sha256').update(fromEnv).digest(); // normalise to 32 bytes
    return cache[name];
  }
  const file = path.join(KEY_DIR, `${name.toLowerCase()}.key`);
  try {
    cache[name] = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
  } catch {
    fs.mkdirSync(KEY_DIR, { recursive: true });
    const key = crypto.randomBytes(32);
    fs.writeFileSync(file, key.toString('hex'), { mode: 0o600 });
    console.log(`[SECRETS] Generated ${name} at ${file} — set ${name} in the environment for production`);
    cache[name] = key;
  }
  return cache[name];
}

/** AES-256-GCM seal: returns "v1.<iv>.<tag>.<ciphertext>" (base64url parts). */
function seal(value, keyName) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(keyName), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

function unseal(sealed, keyName) {
  const [v, iv, tag, ct] = String(sealed).split('.');
  if (v !== 'v1') throw new Error('Unknown seal version');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(keyName), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  const pt = Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]);
  return JSON.parse(pt.toString('utf8'));
}

function hmac(keyName, data) {
  return crypto.createHmac('sha256', getKey(keyName)).update(data).digest('hex');
}

module.exports = { getKey, seal, unseal, hmac };
