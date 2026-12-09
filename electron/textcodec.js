'use strict';
const iconv = require('iconv-lite');

const BOMS = [
  { enc: 'utf-8', bytes: [0xef, 0xbb, 0xbf], skip: 3 },
  { enc: 'utf-16le', bytes: [0xff, 0xfe], skip: 2 },
  { enc: 'utf-16be', bytes: [0xfe, 0xff], skip: 2 }
];

const SUPPORTED = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1251', 'windows-1252', 'koi8-r', 'iso-8859-5', 'ibm866'];

function bom(buf) {
  for (const b of BOMS) {
    if (buf.length >= b.bytes.length && b.bytes.every((x, i) => buf[i] === x)) return b;
  }
  return null;
}

/** Detect text encoding: BOM first, then strict UTF-8 validation, then Windows-1251 (RU default). */
function detect(buf) {
  if (!buf || !buf.length) return 'utf-8';
  const b = bom(buf);
  if (b) return b.enc;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf.slice(0, Math.min(buf.length, 256 * 1024)));
    return 'utf-8';
  } catch (_) {
    // count cyrillic-ish bytes in cp1251 range to prefer windows-1251 over latin1
    let cyr = 0;
    const n = Math.min(buf.length, 64 * 1024);
    for (let i = 0; i < n; i++) if (buf[i] >= 0xc0 && buf[i] <= 0xff) cyr++;
    return cyr > n * 0.02 ? 'windows-1251' : 'windows-1252';
  }
}

function decode(buf, enc) {
  const e = enc && enc !== 'auto' ? String(enc).toLowerCase() : detect(buf);
  const b = e === detect(buf) ? bom(buf) : null;
  const body = b ? buf.slice(b.skip) : buf;
  if (e === 'utf-8' || e === 'utf-16le' || e === 'utf-16be') {
    try {
      return { text: new TextDecoder(e === 'utf-16be' ? 'utf-16be' : e).decode(body), encoding: e };
    } catch (_) {
      return { text: body.toString('utf8'), encoding: 'utf-8' };
    }
  }
  if (iconv.encodingExists(e)) return { text: iconv.decode(body, e), encoding: e };
  return { text: body.toString('utf8'), encoding: 'utf-8' };
}

function encode(text, enc) {
  const e = String(enc || 'utf-8').toLowerCase();
  if (e === 'utf-8') return Buffer.from(text, 'utf8');
  if (e === 'utf-16le') return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
  if (e === 'utf-16be') {
    const le = Buffer.from(text, 'utf16le');
    le.swap16();
    return Buffer.concat([Buffer.from([0xfe, 0xff]), le]);
  }
  if (iconv.encodingExists(e)) return iconv.encode(text, e);
  return Buffer.from(text, 'utf8');
}

module.exports = { detect, decode, encode, SUPPORTED };
