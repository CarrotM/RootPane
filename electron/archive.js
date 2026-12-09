'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { execFile, spawn } = require('child_process');

let BIN = null;
function bin() {
  if (BIN) return BIN;
  const platform = require('./platform');
  const found = platform.sevenZip();
  BIN = found || (process.platform === 'win32' ? '7z.exe' : '7z');
  return BIN;
}

function missingBinaryError() {
  const hint = process.platform === 'win32'
    ? 'Установите 7-Zip (https://7-zip.org) или положите 7z.exe в папку resources/7zip.'
    : process.platform === 'darwin'
      ? 'Установите p7zip: brew install sevenzip (или p7zip), либо положите бинарник 7zz в resources/7zip.'
      : 'Установите p7zip-full: sudo apt install p7zip-full (Debian/Ubuntu), sudo dnf install p7zip (Fedora).';
  return new Error('Не найден 7-Zip. ' + hint);
}

function assertBin() {
  const platform = require('./platform');
  const p = platform.sevenZip();
  if (p) return p;
  // имя из PATH проверяем лениво: execFile сам скажет, если его нет
  return bin();
}

const iconv = require('iconv-lite');
// архивы, которые 7-Zip отдаёт в cp866 (старые zip из Windows): имена в них
// внутри 7-Zip соответствуют «испорченному» cp850-представлению
const LEGACY = new Set();

/** имя, которое 7-Zip ожидает в аргументах для legacy-zip */
function legacyVariant(name) {
  return String(name).split('/').map((seg) => {
    if (!/[\u0400-\u04FF]/.test(seg)) return seg;
    try { return iconv.decode(iconv.encode(seg, 'cp866'), 'cp850'); } catch (_) { return seg; }
  }).join('/');
}

/** 7-Zip печатает имена в консольной кодировке; для старых zip это cp866. */
function decode7zText(buf) {
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('�')) return utf8;
  return iconv.decode(buf, 'cp866');
}

/** 7-Zip пишет имена legacy-zip как cp850-представление cp866-байтов; разворачиваем. */
function fixLegacyName(name) {
  if (!/[ -ÿ]/.test(name) || /[Ѐ-ӿ]/.test(name)) return name;
  try {
    const fixed = iconv.decode(iconv.encode(name, 'cp850'), 'cp866');
    if (fixed !== name && /[Ѐ-ӿ]/.test(fixed)) return fixed;
  } catch (_) {}
  return name;
}

function fixLegacyPath(rawPath, key) {
  let changed = false;
  const parts = String(rawPath).split('/').map((seg) => {
    const f = fixLegacyName(seg);
    if (f !== seg) changed = true;
    return f;
  });
  if (changed) LEGACY.add(key);
  return parts.join('/');
}

async function fixLegacyTree(dir) {
  let items = [];
  try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
  for (const it of items) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) {
      await fixLegacyTree(p);
      const fixed = fixLegacyName(it.name);
      if (fixed !== it.name) await fsp.rename(p, path.join(dir, fixed)).catch(() => {});
    } else {
      const fixed = fixLegacyName(it.name);
      if (fixed !== it.name) await fsp.rename(p, path.join(dir, fixed)).catch(() => {});
    }
  }
}

const ARCHIVE_EXT = /\.(7z|zip|rar|tar|gz|tgz|bz2|tbz2|xz|txz|zst|iso|wim|cab|lzma|lz4|zipx|jar|war|apk|epub|arj|lzh|z)$/i;
const isArchive = (name) => ARCHIVE_EXT.test(String(name || ''));

function run(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(assertBin(), ['-sccUTF-8', ...args], { windowsHide: true, maxBuffer: 1024 * 1024 * 256, encoding: 'buffer', ...opts }, (err, stdout, stderr) => {
      const out = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
      const errBuf = Buffer.isBuffer(stderr) ? stderr : Buffer.from(stderr || '');
      if (err) {
        if (err.code === 'ENOENT') return reject(missingBinaryError());
        const msg = errBuf.toString('utf8') || err.message;
        const e = new Error(msg);
        e.code = err.code;
        e.stderr = msg;
        e.stdout = out;
        return reject(e);
      }
      resolve({ stdout: out, stderr: errBuf.toString('utf8') });
    });
    if (opts.input) { child.stdin.write(opts.input); child.stdin.end(); }
    if (opts.onSpawn) opts.onSpawn(child);
  });
}

const cache = new Map();

async function rawList(archivePath, password) {
  let key = '';
  try { const st = fs.statSync(archivePath); key = `${st.size}:${st.mtimeMs}`; } catch (_) { key = 'x'; }
  const hit = cache.get(archivePath);
  if (hit && hit.key === key) return hit.entries;
  const args = ['l', '-slt', '-bd', archivePath];
  if (password) args.push('-p' + password);
  const { stdout } = await run(args).catch(async (e) => {
    // encrypted header listing without password
    if (/password/i.test(e.stderr || '')) {
      const r = await run(['l', '-slt', '-bd', '-p', archivePath]).catch((e2) => { throw Object.assign(new Error('ARCHIVE_PASSWORD'), { kind: 'password' }); });
      return r;
    }
    throw e;
  });
  const text = decode7zText(stdout);
  if (stdout.toString('utf8').includes('�')) LEGACY.add(archivePath);
  const entries = [];
  let cur = null;
  let inList = false;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!inList) {
      if (/^-{4,}$/.test(t)) inList = true;
      continue;
    }
    if (/^Path = /.test(t)) {
      if (cur && cur.Path) entries.push(cur);
      cur = {};
    }
    if (!cur) continue;
    const m = t.match(/^([A-Za-z][A-Za-z ]*?) = ?(.*)$/);
    if (m) cur[m[1].trim()] = m[2];
  }
  if (cur && cur.Path) entries.push(cur);
  const list = entries
    .map((e) => {
      let rawPath = fixLegacyPath(String(e.Path || '').split(String.fromCharCode(92)).join('/'), archivePath);
      if (!rawPath) return null;
      return {
        name: rawPath.replace(/\/$/, '').split('/').pop(),
        path: rawPath.replace(/\/$/, ''),
        isDir: e.Folder === '+' || /\/$/.test(e.Path || '') || /^D/.test(e.Attributes || ''),
        size: parseInt(e.Size, 10) || 0,
        packed: parseInt(e['Packed Size'], 10) || 0,
        mtime: Date.parse(e.Modified) || 0,
        encrypted: /^E/.test(e.Attributes || '') || e.Encrypted === '+',
        crc: e.CRC || '',
        method: e.Method || ''
      };
    })
    .filter(Boolean);
  cache.set(archivePath, { key, entries: list });
  return list;
}

function normalizePrefix(inner) {
  let p = String(inner || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (p && !p.endsWith('/')) p += '/';
  return p;
}

/** List immediate children of inner path inside archive */
async function list(archivePath, inner, password) {
  const all = await rawList(archivePath, password);
  const prefix = normalizePrefix(inner);
  const map = new Map();
  for (const e of all) {
    if (!e.path.startsWith(prefix) || e.path === prefix.replace(/\/$/, '')) continue;
    const rest = e.path.slice(prefix.length);
    if (!rest) continue;
    const seg = rest.split('/')[0];
    if (!seg) continue;
    const isDir = rest.includes('/') || e.isDir;
    const key = seg + (isDir ? '/' : '');
    const cur = map.get(key);
    if (cur) {
      if (!isDir) cur.size += e.size;
      cur.mtime = Math.max(cur.mtime, e.mtime);
    } else {
      map.set(key, {
        name: seg,
        path: prefix + seg + (isDir ? '/' : ''),
        inner: prefix + seg + (isDir ? '/' : ''),
        isDir,
        size: isDir ? 0 : e.size,
        mtime: e.mtime,
        encrypted: e.encrypted
      });
    }
  }
  return [...map.values()].sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
}

async function readFile(archivePath, inner, password, max = 32 * 1024 * 1024) {
  const innerArg = LEGACY.has(archivePath) ? legacyVariant(inner) : inner;
  const args = ['x', '-so', '-y', archivePath, innerArg];
  if (password) args.push('-p' + password);
  const { stdout } = await run(args, { maxBuffer: max + 1024 * 1024 });
  if (stdout.length > max) throw new Error('Файл слишком большой');
  return stdout;
}

async function extract(archivePath, destDir, items, password, onProgress) {
  const args = ['x', '-y', '-bd', '-o' + destDir, archivePath];
  if (password) args.push('-p' + password);
  if (items && items.length) {
    const mapped = LEGACY.has(archivePath) ? items.map((x) => legacyVariant(x)) : items;
    args.push(...mapped);
  }
  const { stderr } = await run(args);
  await fixLegacyTree(destDir);
  return { dest: destDir, log: stderr };
}

async function extractHere(archivePath, destDir, password) {
  return extract(archivePath, destDir, null, password);
}

async function create(destPath, files, format = '7z', opts = {}) {
  const fmt = format.toLowerCase();
  const args = ['a', '-y', '-bd'];
  let target = destPath;
  let temp = null;
  if (fmt === 'tar.gz' || fmt === 'tgz') {
    temp = destPath.replace(/\.(tar\.gz|tgz)$/i, '') + '.tmp.tar';
    args.push('-ttar', temp, ...files);
    await run(args);
    const g = ['a', '-y', '-bd', '-tgzip', destPath, temp];
    await run(g);
    try { fs.unlinkSync(temp); } catch (_) {}
    return { path: destPath };
  }
  if (fmt === 'tar.bz2' || fmt === 'tbz2') {
    temp = destPath.replace(/\.(tar\.bz2|tbz2)$/i, '') + '.tmp.tar';
    await run(['a', '-y', '-bd', '-ttar', temp, ...files]);
    await run(['a', '-y', '-bd', '-tbzip2', destPath, temp]);
    try { fs.unlinkSync(temp); } catch (_) {}
    return { path: destPath };
  }
  args.push('-' + (fmt === '7z' ? 't7z' : 't' + fmt), target, ...files);
  if (opts.password) args.push('-p' + opts.password, fmt === '7z' ? '-mhe=on' : '-mem=AES256');
  if (opts.level) args.push('-mx=' + opts.level);
  const { stderr } = await run(args);
  return { path: destPath, log: stderr };
}

async function test(archivePath, password) {
  const args = ['t', '-bd', archivePath];
  if (password) args.push('-p' + password);
  try {
    const { stderr } = await run(args);
    return { ok: true, log: stderr };
  } catch (e) {
    return { ok: false, log: e.stderr || e.message };
  }
}

module.exports = { bin, isArchive, list, readFile, extract, extractHere, create, test, rawList };
