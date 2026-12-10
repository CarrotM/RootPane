'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { pipeline } = require('stream/promises');
const textcodec = require('./textcodec');

const ops = new Map(); // opId -> {cancelled}

function newOp(id) {
  const token = { cancelled: false };
  if (id) ops.set(id, token);
  return token;
}
function cancelOp(id) {
  const t = ops.get(id);
  if (t) t.cancelled = true;
  return !!t;
}
function finishOp(id) { if (id) ops.delete(id); }

const isHiddenName = (n) => n.startsWith('.') || /^(desktop\.ini|thumbs\.db|\$recycle\.bin|System Volume Information)$/i.test(n);

async function list(dir, opts = {}) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const out = new Array(entries.length);
  let cursor = 0;
  const CONCURRENCY = Math.min(96, Math.max(8, entries.length));
  const worker = async () => {
    for (;;) {
      const i = cursor++;
      if (i >= entries.length) return;
      const e = entries[i];
      const full = path.join(dir, e.name);
      let st = null;
      try { st = await fsp.lstat(full); } catch (_) {}
      const isDir = e.isDirectory() || (st && st.isSymbolicLink() && await isDirTarget(full));
      out[i] = {
        name: e.name,
        path: full,
        isDir: !!isDir,
        isLink: e.isSymbolicLink(),
        size: st ? st.size : 0,
        mtime: st ? st.mtimeMs : 0,
        hidden: isHiddenName(e.name),
        mode: st ? st.mode : 0
      };
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return out;
}

async function isDirTarget(p) {
  try { const s = await fsp.stat(p); return s.isDirectory(); } catch (_) { return false; }
}

async function drives() {
  const out = [];
  if (process.platform === 'win32') {
    const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    for (const l of letters) {
      const root = `${l}:\\`;
      try {
        if (!fs.existsSync(root)) continue;
        let total = 0, free = 0;
        try { const s = await fsp.statfs(root); total = s.blocks * s.bsize; free = s.bavail * s.bsize; } catch (_) {}
        out.push({ letter: l, path: root, label: await volumeLabel(l), total, free, kind: 'fixed' });
      } catch (_) {}
    }
  } else {
    return require('./platform').drives(process.platform);
  }
  return out;
}

async function volumeLabel(letter) {
  return new Promise((resolve) => {
    const { execFile } = require('child_process');
    execFile('cmd', ['/c', `vol ${letter}:`], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve('');
      const m = stdout.match(/Volume in drive .* is (.+)/i) || stdout.match(/Том в устройстве .* имеет метку (.+)/i);
      resolve(m ? m[1].trim() : '');
    });
  });
}

async function stat(p) {
  const st = await fsp.stat(p);
  return { size: st.size, mtime: st.mtimeMs, isDir: st.isDirectory(), mode: st.mode };
}

async function mkdir(p) {
  await fsp.mkdir(p, { recursive: true });
  return p;
}

async function uniqueName(dir, name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let i = 1;
  for (;;) {
    const candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
    i++;
  }
}

function resolveConflict(destPath, policy) {
  if (!fs.existsSync(destPath)) return destPath;
  if (policy === 'overwrite' || policy === 'replace') return destPath;
  if (policy === 'skip') return null;
  return uniqueName(path.dirname(destPath), path.basename(destPath));
}

async function copyRecursive(src, dest, ctx) {
  if (ctx.token.cancelled) throw new Error('CANCELLED');
  const st = await fsp.lstat(src);
  if (st.isDirectory()) {
    await fsp.mkdir(dest, { recursive: true });
    const items = await fsp.readdir(src);
    for (const it of items) {
      await copyRecursive(path.join(src, it), path.join(dest, it), ctx);
    }
    try { await fsp.utimes(dest, st.atime, st.mtime); } catch (_) {}
  } else {
    await copyFileStream(src, dest, ctx);
    try { await fsp.utimes(dest, st.atime, st.mtime); } catch (_) {}
  }
}

async function copyFileStream(src, dest, ctx) {
  const st = await fsp.stat(src);
  const total = st.size;
  let done = 0;
  const rs = fs.createReadStream(src, { highWaterMark: 1024 * 1024 });
  const ws = fs.createWriteStream(dest);
  rs.on('data', (chunk) => {
    done += chunk.length;
    ctx.progress(ctx.current, total, done);
  });
  await pipeline(rs, ws);
  if (ctx.token.cancelled) throw new Error('CANCELLED');
}

/**
 * Copy local files.
 * opts: {policy:'ask'|'overwrite'|'skip'|'rename', opId, onProgress}
 */
async function copy(paths, destDir, opts = {}) {
  const token = newOp(opts.opId);
  const plan = [];
  let conflicts = [];
  const destName = opts.destName && paths.length === 1 ? String(opts.destName) : '';
  for (const p of paths) {
    if (destName) {
      const target = path.join(destDir, destName);
      if (path.resolve(target) === path.resolve(p)) continue;
      if (fs.existsSync(target)) conflicts.push(target);
      continue;
    }
    if (path.dirname(p) === path.resolve(destDir) && path.basename(p)) {
      // copying into same dir -> rename copy
      plan.push({ src: p, dest: await uniqueName(destDir, path.basename(p)) });
      continue;
    }
    const target = path.join(destDir, path.basename(p));
    if (fs.existsSync(target)) conflicts.push(target);
  }
  if (conflicts.length && (opts.policy === 'ask' || !opts.policy)) {
    finishOp(opts.opId);
    return { needsDecision: true, conflicts };
  }
  for (const p of paths) {
    let base = destName ? path.join(destDir, destName) : path.join(destDir, path.basename(p));
    if (plan.some((x) => x.src === p)) continue;
    if (destName) {
      if (path.resolve(base) === path.resolve(p)) continue;
      const pol = opts.policy === 'ask' ? 'rename' : opts.policy;
      if (pol === 'skip' && fs.existsSync(base)) continue;
      if (pol === 'overwrite') { try { await remove([base], { trash: false }); } catch (_) {} }
      if (pol === 'rename') base = await uniqueName(destDir, destName);
      plan.push({ src: p, dest: base });
      continue;
    }
    const resolved = resolveConflict(base, opts.policy === 'ask' ? 'rename' : opts.policy);
    if (resolved) plan.push({ src: p, dest: resolved });
  }
  const totalBytes = (await Promise.all(plan.map(async (x) => treeSize(x.src)))).reduce((a, b) => a + b, 0);
  let processed = 0;
  let copied = 0;
  try {
    for (const item of plan) {
      if (token.cancelled) break;
      await copyRecursive(item.src, item.dest, {
        token,
        current: path.basename(item.src),
        progress: (name, fileTotal, fileDone) => {
          if (opts.onProgress) opts.onProgress({ op: 'copy', name, bytes: processed + fileDone, totalBytes, files: copied, filesTotal: plan.length });
        }
      });
      processed += await treeSize(item.src);
      copied++;
    }
  } finally {
    finishOp(opts.opId);
  }
  if (token.cancelled) return { cancelled: true, copied };
  return { copied, total: plan.length, needsDecision: false };
}

async function treeSize(p) {
  try {
    const st = await fsp.lstat(p);
    if (!st.isDirectory()) return st.size;
    let sum = 0;
    for (const it of await fsp.readdir(p)) sum += await treeSize(path.join(p, it));
    return sum;
  } catch (_) { return 0; }
}

async function move(paths, destDir, opts = {}) {
  const token = newOp(opts.opId);
  let done = 0;
  try {
    const destName = opts.destName && paths.length === 1 ? String(opts.destName) : '';
    for (const p of paths) {
      if (token.cancelled) break;
      if (!destName && path.resolve(path.dirname(p)) === path.resolve(destDir)) continue;
      let target = path.join(destDir, destName || path.basename(p));
      if (destName && path.resolve(target) === path.resolve(p)) continue;
      if (fs.existsSync(target)) {
        if (opts.policy === 'skip') continue;
        if (opts.policy === 'overwrite') { await remove([target], { trash: false }); }
        else target = await uniqueName(destDir, path.basename(p));
      }
      try {
        await fsp.rename(p, target);
      } catch (e) {
        if (e.code === 'EXDEV') {
          await copyRecursive(p, target, { token, progress: () => {} });
          await remove([p], { trash: false });
        } else throw e;
      }
      done++;
      if (opts.onProgress) opts.onProgress({ op: 'move', name: path.basename(p), bytes: done, totalBytes: paths.length, files: done, filesTotal: paths.length });
    }
  } finally { finishOp(opts.opId); }
  return { moved: done, cancelled: token.cancelled };
}

async function remove(paths, opts = {}) {
  const { shell } = require('electron');
  const errors = [];
  for (const p of paths) {
    try {
      if (opts.trash) await shell.trashItem(p);
      else await fsp.rm(p, { recursive: true, force: true, maxRetries: 3 });
    } catch (e) {
      errors.push({ path: p, error: e.message });
    }
  }
  return { removed: paths.length - errors.length, errors };
}

async function readText(p, max = 8 * 1024 * 1024, encoding = 'auto') {
  const st = await fsp.stat(p);
  if (st.size > max) throw new Error('Файл слишком большой для редактора (' + formatBytes(st.size) + ')');
  const buf = await fsp.readFile(p);
  const dec = textcodec.decode(buf, encoding);
  return { text: dec.text, size: st.size, mtime: st.mtimeMs, encoding: dec.encoding };
}

function decodeBuf(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  return buf.toString('utf8');
}

async function writeText(p, text, encoding = 'utf-8') {
  const buf = textcodec.encode(text, encoding);
  await fsp.writeFile(p, buf);
  return { mtime: (await fsp.stat(p)).mtimeMs, size: buf.length, encoding };
}

function formatBytes(n) {
  const u = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}

async function search(root, query, opts = {}) {
  const q = String(query || '').toLowerCase();
  const limit = opts.limit || 2000;
  const results = [];
  const stack = [root];
  let scanned = 0;
  while (stack.length && results.length < limit) {
    const dir = stack.pop();
    let items;
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const it of items) {
      if (results.length >= limit) break;
      if (!opts.hidden && isHiddenName(it.name)) continue;
      scanned++;
      const full = path.join(dir, it.name);
      if (it.name.toLowerCase().includes(q)) {
        let st = null;
        try { st = await fsp.lstat(full); } catch (_) {}
        results.push({ name: it.name, path: full, isDir: it.isDirectory(), size: st ? st.size : 0, mtime: st ? st.mtimeMs : 0 });
      }
      if (it.isDirectory() && !it.name.startsWith('.')) stack.push(full);
    }
  }
  return { results, scanned, truncated: results.length >= limit };
}

async function dirSizes(dir) {
  const items = await list(dir);
  const out = {};
  await Promise.all(items.map(async (i) => {
    out[i.name] = i.isDir ? await treeSize(i.path) : i.size;
  }));
  return out;
}

async function openPath(p) {
  const { shell } = require('electron');
  const err = await shell.openPath(p);
  if (err) throw new Error(err);
}

async function revealPath(p) {
  const { shell } = require('electron');
  shell.showItemInFolder(p);
}

module.exports = { list, drives, stat, mkdir, copy, move, remove, readText, writeText, search, treeSize, dirSizes, openPath, revealPath, cancelOp, uniqueName, formatBytes, isHiddenName };
