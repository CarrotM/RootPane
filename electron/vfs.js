'use strict';
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const fsops = require('./fsops');
const archive = require('./archive');
const ssh = require('./ssh');
const store = require('./store');
const textcodec = require('./textcodec');
const sniff = require('./sniff');

const b64e = (s) => Buffer.from(s, 'utf8').toString('base64url');
const b64d = (s) => Buffer.from(s, 'base64url').toString('utf8');

/** Parse a virtual URI into a descriptor */
/** Сессия с включённым sudo: чтение/запись можно повторить под root. */
function canSudo(sessionId) {
  const s = ssh.getSftpSession(sessionId);
  return !!(s && s.sudoPassword);
}

function isPermError(e) {
  return /EACCES|EPERM|Permission denied|permission denied|Access denied/i.test(String((e && e.message) || e || ''));
}

function parse(uri) {
  if (!uri) return { kind: 'local', path: '' };
  if (typeof uri === 'string' && uri.startsWith('sftp://')) {
    const rest = uri.slice('sftp://'.length);
    const idx = rest.indexOf('/');
    const sid = idx === -1 ? rest : rest.slice(0, idx);
    const p = idx === -1 ? '/' : rest.slice(idx);
    return { kind: 'sftp', sessionId: sid, path: p || '/', uri };
  }
  if (typeof uri === 'string' && uri.startsWith('arc://')) {
    const rest = uri.slice('arc://'.length);
    const idx = rest.indexOf('!/');
    const enc = idx === -1 ? rest : rest.slice(0, idx);
    const inner = idx === -1 ? '' : rest.slice(idx + 2);
    return { kind: 'arc', archiveUri: b64d(enc), inner, uri };
  }
  return { kind: 'local', path: uri, uri };
}

function sftpUri(sessionId, p) {
  const clean = '/' + String(p || '/').replace(/^\/+/, '');
  return `sftp://${sessionId}${clean}`;
}

function arcUri(archiveUri, inner) {
  const clean = String(inner || '').replace(/^\/+/, '');
  return `arc://${b64e(archiveUri)}!/${clean}`;
}

function join(uri, name) {
  const d = parse(uri);
  if (d.kind === 'local') {
    if (/^[a-zA-Z]:\\?$/.test(d.path)) return d.path.replace(/\\?$/, '\\') + name;
    return path.join(d.path, name);
  }
  if (d.kind === 'sftp') return sftpUri(d.sessionId, path.posix.join(d.path, name));
  return arcUri(d.archiveUri, path.posix.join(d.inner, name));
}

function parent(uri) {
  const d = parse(uri);
  if (d.kind === 'local') {
    const p = path.dirname(d.path.replace(/[\\/]+$/, '') || d.path);
    return p;
  }
  if (d.kind === 'sftp') {
    if (d.path === '/' || !d.path) return sftpUri(d.sessionId, '/');
    const p = path.posix.dirname(d.path);
    return sftpUri(d.sessionId, p === '.' ? '/' : p);
  }
  if (!d.inner || d.inner === '/') {
    const a = parse(d.archiveUri);
    return a.kind === 'local' ? path.dirname(a.path) : a.uri;
  }
  const p = path.posix.dirname(d.inner);
  return arcUri(d.archiveUri, p === '.' ? '' : p);
}

function name(uri) {
  const d = parse(uri);
  if (d.kind === 'local') return path.basename(d.path.replace(/[\\/]+$/, '')) || d.path;
  if (d.kind === 'sftp') return path.posix.basename(d.path) || '/';
  return path.posix.basename(d.inner) || name(d.archiveUri);
}

function displayPath(uri) {
  const d = parse(uri);
  if (d.kind === 'local') return d.path;
  if (d.kind === 'sftp') {
    const s = ssh.sftpSessions.get(d.sessionId);
    const host = s ? `${s.conn.user}@${s.conn.host}` : 'sftp';
    return `${host}:${d.path}`;
  }
  return `${name(d.archiveUri)}/${d.inner || ''}`;
}

function parseDate(s) { const t = Date.parse(s); return isNaN(t) ? 0 : t; }

async function list(uri, opts = {}) {
  const d = parse(uri);
  let entries = [];
  let resolvedPath = uri;
  if (d.kind === 'local') {
    resolvedPath = d.path;
    entries = await fsops.list(d.path, opts);
    entries = entries.map((e) => ({ ...e, uri: e.path, ext: path.extname(e.name).slice(1).toLowerCase(), archive: archive.isArchive(e.name) && !e.isDir }));
  } else if (d.kind === 'sftp') {
    const real = await ssh.sftpResolve(d.sessionId, d.path);
    resolvedPath = sftpUri(d.sessionId, real);
    // в режиме sudo каталоги читаются через root, иначе /var/log/apache2 недоступен
    const items = opts.sudo ? await ssh.sudoList(d.sessionId, real) : await ssh.sftpList(d.sessionId, real);
    entries = items.map((e) => ({ ...e, uri: sftpUri(d.sessionId, e.path), ext: path.posix.extname(e.name).slice(1).toLowerCase(), archive: archive.isArchive(e.name) && !e.isDir }));
  } else {
    resolvedPath = d.uri;
    const items = await archive.list(parse(d.archiveUri).path, d.inner);
    entries = items.map((e) => ({
      name: e.name,
      uri: arcUri(d.archiveUri, e.inner),
      path: e.path,
      isDir: e.isDir,
      isLink: false,
      size: e.size,
      mtime: e.mtime,
      hidden: e.name.startsWith('.'),
      archive: archive.isArchive(e.name) && !e.isDir,
      ext: path.posix.extname(e.name).slice(1).toLowerCase()
    }));
  }
  return { entries, uri: resolvedPath, kind: d.kind, label: displayPath(resolvedPath) };
}

async function stat(uri) {
  const d = parse(uri);
  if (d.kind === 'local') return { ...(await fsops.stat(d.path)), kind: 'local' };
  if (d.kind === 'sftp') return { ...(await ssh.sftpStatPath(d.sessionId, d.path)), kind: 'sftp' };
  const items = await list(parent(uri));
  const n = name(uri);
  const e = items.entries.find((x) => x.name === n);
  return e ? { size: e.size, mtime: e.mtime, isDir: e.isDir, kind: 'arc' } : { size: 0, mtime: 0, isDir: false, kind: 'arc' };
}

async function ensureLocalDir(p) {
  await fsp.mkdir(p, { recursive: true });
}

async function mkdir(uri, folderName) {
  const d = parse(uri);
  const target = folderName ? join(uri, folderName) : uri;
  const t = parse(target);
  if (t.kind === 'local') { await fsops.mkdir(t.path); return t.path; }
  if (t.kind === 'sftp') {
    try { return await ssh.sftpMkdir(t.sessionId, t.path); }
    catch (e) {
      if (!canSudo(t.sessionId) || !isPermError(e)) throw e;
      return ssh.sudoMkdir(t.sessionId, t.path);
    }
  }
  throw new Error('Нельзя создавать папки внутри архива');
}

async function rename(uri, newName) {
  const d = parse(uri);
  const dest = join(parent(uri), newName);
  if (d.kind === 'local') { await fsp.rename(d.path, dest); return dest; }
  if (d.kind === 'sftp') {
    const dst = path.posix.join(path.posix.dirname(d.path), newName);
    try { await ssh.sftpRename(d.sessionId, d.path, dst); }
    catch (e) {
      if (!canSudo(d.sessionId) || !isPermError(e)) throw e;
      await ssh.sudoRename(d.sessionId, d.path, dst);
    }
    return sftpUri(d.sessionId, dst);
  }
  throw new Error('Переименование внутри архива недоступно');
}

async function remove(uris, opts = {}) {
  const result = { removed: 0, errors: [] };
  const locals = [];
  const remotes = [];
  for (const u of uris) {
    const d = parse(u);
    if (d.kind === 'local') locals.push(d.path);
    else if (d.kind === 'sftp') remotes.push({ sid: d.sessionId, p: d.path });
    else result.errors.push({ path: u, error: 'Удаление внутри архива недоступно' });
  }
  if (locals.length) {
    const r = await fsops.remove(locals, { trash: opts.trash });
    result.removed += r.removed;
    result.errors.push(...r.errors);
  }
  const bySession = new Map();
  for (const r of remotes) {
    if (!bySession.has(r.sid)) bySession.set(r.sid, []);
    bySession.get(r.sid).push(r.p);
  }
  for (const [sid, paths] of bySession) {
    const r = await ssh.sftpRemove(sid, paths);
    let failed = r.errors.map((e) => e.path);
    let ok = paths.length - r.errors.length;
    if (failed.length && canSudo(sid)) {
      try {
        await ssh.sudoRemove(sid, failed);
        ok += failed.length;
        failed = [];
      } catch (_) {}
    }
    result.removed += ok;
    if (failed.length) result.errors.push(...r.errors.filter((e) => failed.includes(e.path)));
  }
  return result;
}

async function readText(uri, max, encoding = 'auto') {
  const d = parse(uri);
  if (d.kind === 'local') return fsops.readText(d.path, max, encoding);
  if (d.kind === 'sftp') {
    try {
      return await ssh.sftpReadText(d.sessionId, d.path, max, encoding);
    } catch (e) {
      if (!canSudo(d.sessionId)) throw e;
      const buf = await ssh.sudoReadBuffer(d.sessionId, d.path);
      if (max && buf.length > max) throw new Error('Файл слишком большой для редактора');
      const dec = textcodec.decode(buf, encoding);
      return { text: dec.text, size: buf.length, mtime: Date.now(), encoding: dec.encoding };
    }
  }
  const a = parse(d.archiveUri);
  const buf = await archive.readFile(a.path, d.inner);
  if (buf.includes(0)) throw new Error('Бинарный файл нельзя открыть в редакторе');
  const dec = textcodec.decode(buf, encoding);
  return { text: dec.text, size: buf.length, mtime: Date.now(), encoding: dec.encoding };
}

async function writeText(uri, text, encoding = 'utf-8') {
  const d = parse(uri);
  if (d.kind === 'local') return fsops.writeText(d.path, text, encoding);
  if (d.kind === 'sftp') {
    try {
      return await ssh.sftpWriteText(d.sessionId, d.path, text, encoding);
    } catch (e) {
      if (!canSudo(d.sessionId)) throw e;
      const buf = textcodec.encode(text, encoding);
      await ssh.sudoWriteFile(d.sessionId, d.path, buf);
      return { mtime: Date.now(), size: buf.length };
    }
  }
  throw new Error('Редактирование внутри архива недоступно — распакуйте файл');
}

async function tempDir() {
  const base = path.join(os.tmpdir(), 'fzssh');
  await ensureLocalDir(base);
  const d = await fsp.mkdtemp(path.join(base, 'f-'));
  return d;
}

async function readBinary(uri, max = 24 * 1024 * 1024) {
  const d = parse(uri);
  if (d.kind === 'local') {
    const st = await fsp.stat(d.path);
    if (st.size > max) throw new Error('Файл слишком большой для просмотра (' + fsops.formatBytes(st.size) + ')');
    return { buffer: await fsp.readFile(d.path), size: st.size };
  }
  if (d.kind === 'sftp') {
    try {
      const st = await ssh.sftpStatPath(d.sessionId, d.path);
      if (st.size > max) throw new Error('Файл слишком большой для просмотра (' + fsops.formatBytes(st.size) + ')');
      return { buffer: await ssh.sftpReadBinary(d.sessionId, d.path), size: st.size };
    } catch (e) {
      if (!canSudo(d.sessionId) || /слишком большой/.test(e.message || '')) throw e;
      const buf = await ssh.sudoReadBuffer(d.sessionId, d.path);
      if (buf.length > max) throw new Error('Файл слишком большой для просмотра (' + fsops.formatBytes(buf.length) + ')');
      return { buffer: buf, size: buf.length };
    }
  }
  const a = parse(d.archiveUri);
  const buf = await archive.readFile(a.path, d.inner, null, max);
  return { buffer: buf, size: buf.length };
}


/** Sniff the beginning of a file: real type matters for .dat/.bin and extension-less files. */
async function detect(uri) {
  try {
    const r = await readChunk(uri, 0, 16384);
    return sniff.detectBuffer(r.data);
  } catch (_) {
    return { kind: 'unknown', ext: '' };
  }
}

async function readChunk(uri, offset = 0, length = 256 * 1024) {
  const d = parse(uri);
  if (d.kind === 'local') {
    const st = await fsp.stat(d.path);
    const len = Math.max(0, Math.min(length, st.size - offset));
    const fd = await fsp.open(d.path, 'r');
    try {
      const buf = Buffer.alloc(len);
      const { bytesRead } = await fd.read(buf, 0, len, offset);
      return { data: buf.slice(0, bytesRead), size: st.size, eof: offset + bytesRead >= st.size };
    } finally {
      await fd.close();
    }
  }
  if (d.kind === 'sftp') {
    const ses = ssh.getSftpSession(d.sessionId);
    if (!ses) throw new Error('SFTP-сессия не активна');
    try {
      const full = await ssh.sftpResolve(d.sessionId, d.path);
      const st = await ssh.sftpStatPath(d.sessionId, d.path);
      const endOff = Math.min(st.size, offset + length) - 1;
      const buf = await new Promise((resolve, reject) => {
        if (st.size === 0) return resolve(Buffer.alloc(0));
        const chunks = [];
        const rs = ses.sftp.createReadStream(full, { start: offset, end: endOff });
        rs.on('data', (c) => chunks.push(c));
        rs.on('error', reject);
        rs.on('end', () => resolve(Buffer.concat(chunks)));
      });
      return { data: buf, size: st.size, eof: offset + buf.length >= st.size };
    } catch (e) {
      if (!canSudo(d.sessionId)) throw e;
      const all = await ssh.sudoReadBuffer(d.sessionId, d.path);
      const part = all.slice(offset, offset + length);
      return { data: part, size: all.length, eof: offset + part.length >= all.length };
    }
  }
  const a = parse(d.archiveUri);
  const full = await archive.readFile(a.path, d.inner);
  return { data: full.slice(offset, offset + length), size: full.length, eof: offset + length >= full.length };
}

/** Decode a byte range as text; with align=true the page starts and ends on line boundaries. */
async function readChunkText(uri, offset, length, encoding = 'auto', align = false) {
  const headBytes = align ? Math.min(65536, Math.max(4096, length >> 4)) : 0;
  const r = await readChunk(uri, offset, length + headBytes);
  let buf = r.data;
  let start = offset;
  if (align && offset > 0) {
    const nl = buf.indexOf(10);
    if (nl >= 0 && nl < headBytes) {
      buf = buf.slice(nl + 1);
      start = offset + nl + 1;
    }
  }
  const dec = textcodec.decode(buf, encoding);
  let text = dec.text;
  const eof = r.eof;
  if (!eof) {
    const cut = text.lastIndexOf(String.fromCharCode(10));
    if (cut >= 0) text = text.slice(0, cut + 1);
  }
  const usedBytes = textcodec.encode(text, dec.encoding).length;
  return { text, encoding: dec.encoding, usedBytes, size: r.size, offset: start, eof };
}

/** Materialise a remote/archive file locally so media elements can stream it. */
async function tempLocal(uri) {
  const d = parse(uri);
  if (d.kind === 'local') return d.path;
  const dir = await tempDir();
  const name = d.kind === 'sftp' ? path.posix.basename(d.path) : path.posix.basename(d.inner);
  const out = path.join(dir, name || 'file');
  if (fs.existsSync(out)) return out;
  if (d.kind === 'sftp') {
    try {
      await ssh.download(d.sessionId, [d.path], dir, {});
    } catch (e) {
      if (!canSudo(d.sessionId)) throw e;
      const buf = await ssh.sudoReadBuffer(d.sessionId, d.path);
      await fsp.writeFile(out, buf);
    }
  } else {
    const a = parse(d.archiveUri);
    const buf = await archive.readFile(a.path, d.inner);
    await fsp.writeFile(out, buf);
  }
  return out;
}

/**
 * Rewrite a byte range of a file without loading it into memory.
 * Used by the block editor for multi-gigabyte files.
 */
async function writeChunk(uri, offset, oldLength, text, encoding = 'utf-8') {
  const d = parse(uri);
  if (d.kind === 'local') {
    const st = await fsp.stat(d.path);
    const start = Math.max(0, Math.min(offset, st.size));
    const end = Math.max(start, Math.min(start + oldLength, st.size));
    const tmp = d.path + '.rptmp-' + Date.now();
    const out = fs.createWriteStream(tmp);
    const copyRange = (from, to) => new Promise((resolve, reject) => {
      if (to <= from) return resolve();
      const rs = fs.createReadStream(d.path, { start: from, end: to - 1 });
      rs.on('error', reject);
      rs.on('end', resolve);
      rs.pipe(out, { end: false });
    });
    try {
      await copyRange(0, start);
      out.write(textcodec.encode(text, encoding));
      await copyRange(end, st.size);
      await new Promise((res, rej) => out.end((err) => (err ? rej(err) : res())));
      await fsp.rename(tmp, d.path);
    } catch (e) {
      try { out.destroy(); } catch (_) {}
      try { await fsp.unlink(tmp); } catch (_) {}
      throw e;
    }
    const nst = await fsp.stat(d.path);
    return { size: nst.size, offset: start, written: size2(encodedLen(text, encoding)) };
  }
  if (d.kind === 'sftp') {
    const ses = ssh.getSftpSession(d.sessionId);
    if (!ses) throw new Error('SFTP-сессия не активна');
    const full = await ssh.sftpResolve(d.sessionId, d.path);
    const payload = textcodec.encode(text, encoding);
    try {
      const st = await ssh.sftpStatPath(d.sessionId, d.path);
      const start = Math.max(0, Math.min(offset, st.size));
      const end = Math.max(start, Math.min(start + oldLength, st.size));
      const dir = await tempDir();
      const tmpPayload = path.join(dir, 'chunk.bin');
      await fsp.writeFile(tmpPayload, payload);
      const remoteTmp = full + '.rptmp';
      const page = remoteTmp + '.page';
      await ssh.putFile(d.sessionId, tmpPayload, page);
      const fullCmd = `head -c ${start} ${sshQuote(full)} > ${sshQuote(remoteTmp)} && cat ${sshQuote(page)} >> ${sshQuote(remoteTmp)} && tail -c +${end + 1} ${sshQuote(full)} >> ${sshQuote(remoteTmp)} && mv -f ${sshQuote(remoteTmp)} ${sshQuote(full)} && rm -f ${sshQuote(page)}`;
      const r = await ssh.sftpExec(d.sessionId, fullCmd, null);
      if (r.code) throw new Error(r.stderr || 'Не удалось записать страницу на сервер');
      const nst = await ssh.sftpStatPath(d.sessionId, d.path);
      return { size: nst.size, offset: start, written: encodedLen(text, encoding) };
    } catch (e) {
      if (!canSudo(d.sessionId)) throw e;
      const all = await ssh.sudoReadBuffer(d.sessionId, d.path);
      const start = Math.max(0, Math.min(offset, all.length));
      const end = Math.max(start, Math.min(start + oldLength, all.length));
      const next = Buffer.concat([all.slice(0, start), payload, all.slice(end)]);
      await ssh.sudoWriteFile(d.sessionId, d.path, next);
      return { size: next.length, offset: start, written: payload.length };
    }
  }
  throw new Error('Редактирование внутри архива недоступно');
}

function size2(n) { return n; }
function encodedLen(text, encoding) { return textcodec.encode(text, encoding).length; }

async function openExternal(uri) {
  const d = parse(uri);
  if (d.kind === 'local') { await fsops.openPath(d.path); return; }
  if (d.kind === 'sftp') {
    const local = await tempLocal(uri);
    await fsops.openPath(local);
    return local;
  }
  const a = parse(d.archiveUri);
  const dir = await tempDir();
  const out = path.join(dir, path.posix.basename(d.inner));
  const buf = await archive.readFile(a.path, d.inner);
  await fsp.writeFile(out, buf);
  await fsops.openPath(out);
  return out;
}

/** Copy/move between any panes. opId is used for progress + cancellation. */
async function transfer({ uris, destUri, mode = 'copy', policy = 'ask', opId, destName, onProgress }) {
  const dd = parse(destUri);
  if (dd.kind === 'arc') throw new Error('Нельзя копировать внутрь архива — используйте распаковку');
  if (mode === 'move' && uris.some((u) => parse(u).kind === 'arc')) throw new Error('Перемещение из архива недоступно');
  const groups = { local: [], sftp: [], arc: [] };
  for (const u of uris) groups[parse(u).kind].push(u);

  const result = { copied: 0, moved: 0, errors: [], needsDecision: false, conflicts: [] };
  const cancelToken = opId ? require('./ssh').newTransfer(opId) : null;

  // local -> local
  if (groups.local.length) {
    if (dd.kind === 'local') {
      const r = mode === 'move'
        ? await fsops.move(groups.local, dd.path, { policy, opId, onProgress })
        : await fsops.copy(groups.local, dd.path, { policy, opId, onProgress, destName });
      if (r.needsDecision) return { ...result, needsDecision: true, conflicts: r.conflicts };
      result.copied += r.copied || 0;
      result.moved += r.moved || 0;
    } else if (dd.kind === 'sftp') {
      const r = await ssh.upload(dd.sessionId, groups.local, dd.path, { onProgress, token: cancelToken });
      result.copied += r.files;
      if (mode === 'move' && !r.errors.length) await fsops.remove(groups.local, { trash: false });
      result.errors.push(...r.errors);
    }
  }
  // sftp -> local
  if (groups.sftp.length && dd.kind === 'local') {
    const bySession = new Map();
    for (const u of groups.sftp) {
      const d = parse(u);
      if (!bySession.has(d.sessionId)) bySession.set(d.sessionId, []);
      bySession.get(d.sessionId).push(d.path);
    }
    for (const [sid, paths] of bySession) {
      const r = await ssh.download(sid, paths, dd.path, { onProgress, token: cancelToken });
      result.copied += r.files;
      result.errors.push(...r.errors);
      if (mode === 'move' && !r.errors.length) await ssh.sftpRemove(sid, paths);
    }
  }
  // sftp -> sftp (same session: direct copy; different: via temp)
  if (groups.sftp.length && dd.kind === 'sftp') {
    const bySession = new Map();
    for (const u of groups.sftp) {
      const d = parse(u);
      if (!bySession.has(d.sessionId)) bySession.set(d.sessionId, []);
      bySession.get(d.sessionId).push(d.path);
    }
    for (const [sid, paths] of bySession) {
      const r = await ssh.remoteCopy(sid, paths, dd.path, dd.sessionId, onProgress, destName, cancelToken);
      result.copied += r.files;
      result.errors.push(...r.errors);
      if (mode === 'move' && !r.errors.length) await ssh.sftpRemove(sid, paths);
    }
  }
  // archive -> local / sftp (extract selected entries)
  if (groups.arc.length) {
    const a = parse(groups.arc[0].archiveUri || groups.arc[0]);
    const items = groups.arc.map((u) => parse(u).inner).filter(Boolean);
    const archiveLocal = parse(a.archiveUri).kind === 'local' ? parse(a.archiveUri).path : null;
    if (!archiveLocal) throw new Error('Архивы в удалённых папках не поддерживаются');
    let target = dd.path;
    if (dd.kind === 'sftp') {
      target = await tempDir();
    }
    const nameHint = name(groups.arc[0]);
    let dest = target;
    if (groups.arc.length === 1 && items.length && items[0].endsWith('/') === false) {
      // single file extraction -> place directly
      dest = target;
    }
    await archive.extract(archiveLocal, dest, items.length ? items : null);
    if (dd.kind === 'sftp') {
      const r = await ssh.upload(dd.sessionId, [target], dd.path, { onProgress });
      result.copied += r.files;
      await fsp.rm(target, { recursive: true, force: true });
    }
    result.copied++;
  }
  return result;
}

async function search(uri, query, opts = {}) {
  const d = parse(uri);
  if (d.kind === 'local') return fsops.search(d.path, query, opts);
  if (d.kind === 'sftp') {
    const dir = await ssh.sftpResolve(d.sessionId, d.path);
    const cmd = `find ${sshQuote(dir)} -maxdepth 8 -iname ${sshQuote('*' + query + '*')} 2>/dev/null | head -n 500`;
    const res = await ssh.sftpExec(d.sessionId, cmd, null);
    const results = res.stdout.split('\n').filter(Boolean).map((p) => ({
      name: path.posix.basename(p), path: p, uri: sftpUri(d.sessionId, p), isDir: false, size: 0, mtime: 0
    }));
    return { results, scanned: results.length, truncated: results.length >= 500 };
  }
  return { results: [], scanned: 0, truncated: false };
}

function sshQuote(s) { return `'${String(s).replace(/'/g, `'\\''`)}'`; }

async function createArchive({ destUri, uris, format = '7z', password, level }) {
  const dd = parse(destUri);
  if (dd.kind !== 'local') throw new Error('Создавать архивы можно только в локальных папках');
  const dest = dd.path;
  await ensureLocalDir(path.dirname(dest));
  const files = [];
  const tmp = await tempDir();
  for (const u of uris) {
    const d = parse(u);
    if (d.kind === 'local') files.push(d.path);
    else if (d.kind === 'sftp') {
      const r = await ssh.download(d.sessionId, [d.path], tmp, {});
      files.push(path.join(tmp, path.posix.basename(d.path)));
    } else {
      const a = parse(d.archiveUri);
      const out = path.join(tmp, path.posix.basename(d.inner));
      const buf = await archive.readFile(a.path, d.inner);
      if (d.inner.endsWith('/')) {
        await fsp.mkdir(out, { recursive: true });
        await archive.extract(a.path, out, [d.inner]);
      } else await fsp.writeFile(out, buf);
      files.push(out);
    }
  }
  const res = await archive.create(dest, files, format, { password, level });
  await fsp.rm(tmp, { recursive: true, force: true });
  return res;
}

async function extractArchive({ archiveUri, entries = [], destUri = null, password, opId }) {
  const ad = parse(archiveUri);
  if (ad.kind === 'arc') throw new Error('Вложенные архивы сначала распакуйте');
  if (ad.kind !== 'local') throw new Error('Поддерживаются локальные архивы');
  const tmp = await tempDir();
  await archive.extract(ad.path, tmp, entries.length ? entries : null, password);
  const dd = destUri ? parse(destUri) : { kind: 'local', path: path.dirname(ad.path) };
  if (dd.kind === 'local') {
    // move extracted content preserving names
    const items = await fsp.readdir(tmp);
    for (const it of items) {
      const from = path.join(tmp, it);
      let to = path.join(dd.path, it);
      if (fs.existsSync(to)) to = await fsops.uniqueName(dd.path, it);
      await fsp.rename(from, to).catch(async () => {
        await fsops.copy([from], dd.path, { policy: 'rename' });
      });
    }
  } else if (dd.kind === 'sftp') {
    await ssh.upload(dd.sessionId, await fsp.readdir(tmp).then((l) => l.map((x) => path.join(tmp, x))), dd.path, {});
  }
  await fsp.rm(tmp, { recursive: true, force: true });
  return { dest: dd.path };
}

async function space(uri) {
  const d = parse(uri);
  if (d.kind === 'local') {
    try {
      const st = await fsp.statfs(d.path);
      let mount = require('path').parse(d.path).root;
      // ближайшая точка, где меняется устройство — это и есть смонтированный раздел
      try {
        const dev = (await fsp.stat(d.path)).dev;
        let cur = d.path;
        for (let i = 0; i < 40; i++) {
          const up = require('path').dirname(cur);
          if (up === cur) break;
          const stUp = await fsp.stat(up);
          if (stUp.dev !== dev) { mount = cur; break; }
          cur = up;
          mount = cur;
        }
      } catch (_) {}
      return { total: st.blocks * st.bsize, free: st.bavail * st.bsize, mount, path: d.path };
    } catch (_) { return null; }
  }
  if (d.kind === 'sftp') {
    try {
      const dir = await ssh.sftpResolve(d.sessionId, d.path);
      const q = sshQuote(dir);
      const r = await ssh.sftpExec(d.sessionId, `df -Pk ${q} 2>/dev/null | tail -n +2`, null);
      const line = String(r.stdout || '').trim().split(String.fromCharCode(10)).filter(Boolean).pop() || '';
      const parts = line.trim().split(/ +/);
      if (parts.length < 6) return null;
      const total = Number(parts[1]) * 1024;
      const free = Number(parts[3]) * 1024;
      const mount = parts.slice(5).join(' ');
      if (!Number.isFinite(total) || total <= 0) return null;
      return { total, free, mount, path: dir };
    } catch (_) { return null; }
  }
  return null;
}

module.exports = {
  parse, join, parent, name, displayPath, list, stat, mkdir, rename, remove, readText, readBinary, readChunk, tempLocal, writeText,
  openExternal, transfer, search, createArchive, extractArchive, space, sftpUri, arcUri, tempDir, writeChunk, readChunkText, detect
};
