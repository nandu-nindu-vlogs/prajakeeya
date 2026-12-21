/**
 * Minimal EXIF reader for JPEG photos: GPS latitude/longitude and DateTimeOriginal.
 * Enough to check that proof-of-work photos were taken on site and when.
 */
function readExif(buf) {
  try {
    if (buf.readUInt16BE(0) !== 0xffd8) return null; // not JPEG
    let off = 2;
    while (off < buf.length - 4) {
      const marker = buf.readUInt16BE(off);
      const len = buf.readUInt16BE(off + 2);
      if (marker === 0xffe1 && buf.toString('ascii', off + 4, off + 10) === 'Exif\0\0') {
        return parseTiff(buf, off + 10);
      }
      if ((marker & 0xff00) !== 0xff00) break;
      off += 2 + len;
    }
  } catch { /* malformed */ }
  return null;
}

function parseTiff(buf, start) {
  const le = buf.toString('ascii', start, start + 2) === 'II';
  const u16 = o => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = o => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));

  function readIfd(ifdOff) {
    const tags = {};
    const n = u16(start + ifdOff);
    for (let i = 0; i < n; i++) {
      const e = start + ifdOff + 2 + i * 12;
      tags[u16(e)] = { type: u16(e + 2), count: u32(e + 4), valueOff: e + 8 };
    }
    return tags;
  }
  const rational = (o) => u32(o) / (u32(o + 4) || 1);
  const rationals3 = (tag) => {
    const p = start + u32(tag.valueOff);
    return [rational(p), rational(p + 8), rational(p + 16)];
  };
  const ascii = (tag) => {
    const p = tag.count > 4 ? start + u32(tag.valueOff) : tag.valueOff;
    return buf.toString('ascii', p, p + tag.count - 1);
  };

  const out = {};
  const ifd0 = readIfd(u32(start + 4));
  if (ifd0[0x8769]) {
    const exif = readIfd(u32(ifd0[0x8769].valueOff));
    if (exif[0x9003]) out.taken_at = ascii(exif[0x9003]).replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T');
  }
  if (ifd0[0x8825]) {
    const gps = readIfd(u32(ifd0[0x8825].valueOff));
    if (gps[2] && gps[4]) {
      const [d, m, s] = rationals3(gps[2]);
      const [d2, m2, s2] = rationals3(gps[4]);
      let lat = d + m / 60 + s / 3600;
      let lng = d2 + m2 / 60 + s2 / 3600;
      if (gps[1] && buf.toString('ascii', gps[1].valueOff, gps[1].valueOff + 1) === 'S') lat = -lat;
      if (gps[3] && buf.toString('ascii', gps[3].valueOff, gps[3].valueOff + 1) === 'W') lng = -lng;
      out.lat = +lat.toFixed(6);
      out.lng = +lng.toFixed(6);
    }
  }
  return out;
}

/** Great-circle distance in km. */
function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371, toR = x => (x * Math.PI) / 180;
  const dLat = toR(lat2 - lat1), dLng = toR(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

module.exports = { readExif, distanceKm };
