// Text to speech with Microsoft's neural voices through the Edge "Read Aloud" service. No key is needed.
// Protocol and the Sec-MS-GEC token are adapted from the MIT-licensed msedge-tts package
// (https://github.com/Migushthe2nd/MsEdgeTTS). That package is not used directly because its
// install script requires pnpm and breaks `npm install` on Render.
const crypto = require('crypto');
const WebSocket = require('ws');

const TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WSS_URL = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';
const GEC_VERSION = '2-143.0.3650.96';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
const ORIGIN = 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold';

// ---- Sec-MS-GEC v2: "<CS64 checksum>-<SHA-256>" of Edge's copyright line + windows ticks + token
const EDGE_COPYRIGHT = 'Copyright (C) Microsoft Corporation. All rights reserved.';
const SWAP1 = [0xEF0569FB, 0x76F50F34, 0xC3EFEA97];
const SWAP2 = [0xC31713DB, 0x1881CE3C, 0x35BD1EC9];
const MIX1 = [0xCF98B111, 0x87085B9F, 0x12CEB96D, 0x257E1D83];
const MIX2 = [0xA27416F5, 0xD38396FF, 0x7C932B89, 0xBFA49F69];
const swapHalves = v => ((v << 16) | (v >>> 16)) >>> 0;
function swapTerm(word, key, [w, s, p]) {
  const sum = Math.imul(word, key) + Math.imul(swapHalves(word), w);
  const product = Math.imul(swapHalves(sum), s) >>> 0;
  return (Math.imul(swapHalves(product), p) + product) >>> 0;
}
function swapAndMultiply(value, mults) {
  for (const m of mults) value = Math.imul(swapHalves(value), m) >>> 0;
  return value;
}
function cs64(message, digest) {
  const k1 = (digest.readUInt32LE(0) | 1) >>> 0;
  const k2 = (digest.readUInt32LE(4) | 1) >>> 0;
  const padded = Buffer.alloc(Math.ceil(message.length / 8) * 8);
  message.copy(padded);
  let swapSum = 0, lastSwap = 0, mix = 0, mixSum = 0;
  for (let o = 0; o < padded.length; o += 8) {
    const a = padded.readUInt32LE(o), b = padded.readUInt32LE(o + 4);
    const firstSwap = swapTerm(a, k1, SWAP1);
    lastSwap = swapTerm(b, k2, SWAP2);
    swapSum = (swapSum + firstSwap + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + a, k1), MIX1); mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + b, k2), MIX2); mixSum = (mixSum + mix) >>> 0;
  }
  const out = Buffer.alloc(8);
  out.writeUInt32LE((lastSwap ^ mix) >>> 0, 0);
  out.writeUInt32LE((swapSum ^ mixSum) >>> 0, 4);
  return out;
}
function secMsGec() {
  const ticks = Math.floor(Date.now() / 1000) + 11644473600;
  const windowsTicks = BigInt(ticks - (ticks % 300)) * 10000000n;
  const message = Buffer.from(EDGE_COPYRIGHT + windowsTicks.toString() + TOKEN, 'utf8');
  const digest = crypto.createHash('sha256').update(message).digest();
  return `${cs64(message, digest).toString('hex').toUpperCase()}-${digest.toString('hex').toUpperCase()}`;
}

const escapeXml = s => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const uuid = () => crypto.randomUUID().replace(/-/g, '');

/** Returns an MP3 buffer of `text` spoken by `voice` (e.g. kn-IN-SapnaNeural). */
function synthesize(text, voice, { rate = '-5%', timeoutMs = 15000 } = {}) {
  const locale = voice.split('-').slice(0, 2).join('-');
  const url = `${WSS_URL}?TrustedClientToken=${TOKEN}&Sec-MS-GEC=${secMsGec()}&Sec-MS-GEC-Version=${GEC_VERSION}&ConnectionId=${uuid()}`;
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { 'User-Agent': UA, Origin: ORIGIN } });
    const chunks = [];
    const done = (err) => { clearTimeout(timer); try { ws.close(); } catch { /* */ } err ? reject(err) : resolve(Buffer.concat(chunks)); };
    const timer = setTimeout(() => done(new Error('Edge TTS timed out')), timeoutMs);
    ws.on('unexpected-response', (req, res) => done(new Error(`Edge TTS handshake ${res.statusCode}`)));
    ws.on('error', e => done(e));
    ws.on('open', () => {
      const ts = new Date().toString();
      ws.send(`X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n`
        + JSON.stringify({ context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' }, outputFormat: 'audio-24khz-48kbitrate-mono-mp3' } } } }));
      const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${locale}">`
        + `<voice name="${voice}"><prosody pitch="+0Hz" rate="${rate}" volume="+0%">${escapeXml(text)}</prosody></voice></speak>`;
      ws.send(`X-RequestId:${uuid()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n${ssml}`);
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        // 2-byte big-endian header length, then headers, then audio
        const headerLen = data.readUInt16BE(0);
        const headers = data.subarray(2, 2 + headerLen).toString();
        if (headers.includes('Path:audio')) chunks.push(data.subarray(2 + headerLen));
      } else if (data.toString().includes('Path:turn.end')) {
        chunks.length ? done() : done(new Error('Edge TTS returned no audio'));
      }
    });
    ws.on('close', () => done(chunks.length ? null : new Error('Edge TTS closed early')));
  });
}

module.exports = { synthesize };
