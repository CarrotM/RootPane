'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { Client } = require('ssh2');
const sshconfig = require('./sshconfig');
const store = require('./store');
const textcodec = require('./textcodec');

const sftpSessions = new Map();
const completeCache = new Map();
const dirListCache = new Map();
const transferTokens = new Map();
function newTransfer(opId) {
  if (!opId) return null;
  const t = { cancelled: false, streams: [] };
  transferTokens.set(opId, t);
  return t;
}
function cancelTransfer(opId) {
  const t = transferTokens.get(opId);
  if (!t) return false;
  t.cancelled = true;
  for (const st of t.streams) { try { st.destroy(); } catch (_) {} }
  return true;
}
const shellSessions = new Map();
let seq = 0;

function defaultKeys() {
  const dir = sshconfig.sshDir();
  const names = ['id_ed25519', 'id_ecdsa', 'id_rsa', 'id_dsa'];
  const out = [];
  for (const n of names) {
    const p = path.join(dir, n);
    try { if (fs.existsSync(p)) out.push(p); } catch (_) {}
  }
  return out;
}

function resolveConnection(input) {
  let conn = input;
  if (typeof input === 'string') conn = store.get().connections.find((c) => c.id === input);
  if (!conn) throw new Error('Подключение не найдено');
  let host = conn.host;
  let user = conn.user;
  let port = conn.port || 22;
  let keyPath = conn.keyPath || '';
  let proxyJump = conn.proxyJump || '';
  const aliasName = conn.configAlias || conn.host;
  if (aliasName) {
    const rec = sshconfig.resolveAlias(aliasName) || sshconfig.findByHost(host || aliasName, user);
    if (rec) {
      if (!host || conn.useConfigHost) host = rec.host || host;
      if (!user) user = rec.user;
      if (!conn.port || conn.useConfigHost) port = rec.port || port;
      if (!keyPath) keyPath = rec.keyPath;
      if (!proxyJump) proxyJump = rec.proxyJump;
    }
  }
  if (!host) throw new Error('Не указан хост');
  return { ...conn, host, user: user || os.userInfo().username, port, keyPath, proxyJump };
}

function authCandidates(conn) {
  const list = [];
  const keyPaths = [];
  const wantPassword = conn.auth === 'password' || (!conn.keyPath && conn.auth !== 'key');
  if (wantPassword && conn.password) list.push({ password: conn.password });
  if (conn.keyPath) keyPaths.push(sshconfig.expandHome(conn.keyPath));
  if (conn.auth === 'key' && !conn.keyPath) keyPaths.push(...defaultKeys());
  if (conn.auth === 'agent') list.push({ agent: process.platform === 'win32' ? 'pageant' : (process.env.SSH_AUTH_SOCK || 'pageant') });
  for (const kp of keyPaths) {
    try {
      const key = fs.readFileSync(kp);
      list.push({ privateKey: key, passphrase: conn.passphrase || undefined, _keyPath: kp });
    } catch (_) {}
  }
  if (conn.password && !list.some((x) => x.password)) list.push({ password: conn.password });
  if (conn.auth === 'key' && !list.length) {
    for (const kp of defaultKeys()) {
      try { list.push({ privateKey: fs.readFileSync(kp) }); } catch (_) {}
    }
  }
  if (conn.agent) list.push({ agent: process.platform === 'win32' ? 'pageant' : (process.env.SSH_AUTH_SOCK || 'pageant') });
  if (!list.length) list.push({ agent: 'pageant' });
  list.push(...defaultKeys().map((kp) => ({ privateKey: fs.readFileSync(kp) })).filter(() => false));
  return list;
}

const AUTH_ERRORS = /All configured authentication methods failed|authentication methods failed|Permission denied|Cannot parse privateKey/i;

async function connect(connInput, opts = {}) {
  const conn = resolveConnection(connInput);
  if (conn.auth === 'password' && !conn.password && !opts.allowEmptyPassword) {
    throw new Error('Не задан пароль для ' + (conn.user || '') + '@' + conn.host + '. Укажите его в настройках подключения.');
  }
  const attempts = authCandidates(conn);
  let lastErr = null;
  for (const auth of attempts) {
    try {
      const client = await new Promise((resolve, reject) => {
        const c = new Client();
        let done = false;
        const timer = setTimeout(() => {
          if (!done) { done = true; try { c.end(); } catch (_) {} reject(new Error('Таймаут подключения к ' + conn.host + ':' + conn.port)); }
        }, opts.timeout || 20000);
        c.on('keyboard-interactive', (name, instr, lang, prompts, finish) => {
          if (conn.password) finish(prompts.map(() => conn.password));
          else finish([]);
        });
        c.on('ready', () => {
          if (done) return;
          done = true; clearTimeout(timer);
          resolve(c);
        });
        c.on('error', (e) => {
          if (done) return;
          done = true; clearTimeout(timer);
          reject(e);
        });
        const cfg = {
          host: conn.host,
          port: conn.port,
          username: conn.user,
          readyTimeout: opts.timeout || 20000,
          keepaliveInterval: 15000,
          keepaliveCountMax: 4,
          tryKeyboard: true,
          algorithms: undefined,
          ...auth
        };
        if (store.get().knownHostsPolicy !== 'strict' && !opts.strictHostKey) {
          cfg.hostVerifier = (key) => {
            try { sshconfig.appendKnownHost(conn.host, conn.port, key.type, key.getPublicSSH().toString('base64')); } catch (_) {}
            return true;
          };
        }
        try { c.connect(cfg); } catch (e) { if (!done) { done = true; clearTimeout(timer); reject(e); } }
      });
      return { client, conn, authUsed: Object.keys(auth).filter((k) => k !== '_keyPath')[0] };
    } catch (e) {
      lastErr = e;
      if (!AUTH_ERRORS.test(e.message || '')) break;
    }
  }
  const hint = /privateKey|Cannot parse/i.test(lastErr && lastErr.message || '')
    ? ' Не удалось прочитать приватный ключ.'
    : '';
  let netHint = '';
  if (process.platform === 'darwin' && /EHOSTUNREACH|ENETUNREACH|EHOSTDOWN/i.test(lastErr && lastErr.message || '')) {
    netHint = ' Проверьте: Системные настройки → Конфиденциальность и безопасность → Локальная сеть → включите RootPane, и маршрут до подсети (VPN может забирать 192.168.x.x).';
  }
  throw new Error('Не удалось подключиться к ' + conn.host + ': ' + (lastErr ? lastErr.message : 'unknown') + hint + netHint);
}

async function sftpConnect(connInput) {
  const { client, conn } = await connect(connInput, {});
  const sftp = await new Promise((resolve, reject) => {
    client.sftp((err, s) => (err ? reject(err) : resolve(s)));
  });
  const id = 'sftp_' + (++seq);
  let home = '/';
  try { home = await new Promise((res, rej) => sftp.realpath('.', (e, p) => (e ? rej(e) : res(p)))); } catch (_) {}
  const ses = { id, client, sftp, conn, home, connectedAt: Date.now() };
  sftpSessions.set(id, ses);
  client.on('close', () => {
    sftpSessions.delete(id);
    if (ses.onClose) ses.onClose();
  });
  client.on('error', () => {});
  return { id, home, conn: { id: conn.id, name: conn.name, host: conn.host, user: conn.user, port: conn.port } };
}

function getSession(id) {
  const s = sftpSessions.get(id);
  if (!s) throw new Error('SFTP-сессия не активна');
  return s;
}

const pStat = (sftp, p) => new Promise((res, rej) => sftp.lstat(p, (e, st) => (e ? rej(e) : res(st))));
const pReadDir = (sftp, p) => new Promise((res, rej) => sftp.readdir(p, (e, l) => (e ? rej(e) : res(l))));
const pRealpath = (sftp, p) => new Promise((res, rej) => sftp.realpath(p, (e, r) => (e ? rej(e) : res(r))));
const pMkdir = (sftp, p) => new Promise((res, rej) => sftp.mkdir(p, (e) => (e ? rej(e) : res())));
const pUnlink = (sftp, p) => new Promise((res, rej) => sftp.unlink(p, (e) => (e ? rej(e) : res())));
const pRmdir = (sftp, p) => new Promise((res, rej) => sftp.rmdir(p, (e) => (e ? rej(e) : res())));
const pRename = (sftp, a, b) => new Promise((res, rej) => sftp.rename(a, b, (e) => (e ? rej(e) : res())));
const pChmod = (sftp, p, m) => new Promise((res, rej) => sftp.chmod(p, m, (e) => (e ? rej(e) : res())));
const pReadFile = (sftp, p) => new Promise((res, rej) => sftp.readFile(p, (e, b) => (e ? rej(e) : res(b))));
const pWriteFile = (sftp, p, b) => new Promise((res, rej) => sftp.writeFile(p, b, (e) => (e ? rej(e) : res())));

const MODE_DIR = 0o040000;
const isDirMode = (m) => (m & 0o170000) === MODE_DIR;
const isLinkMode = (m) => (m & 0o170000) === 0o120000;

async function sftpList(sessionId, dir) {
  const s = getSession(sessionId);
  const items = await pReadDir(s.sftp, dir || '.');
  return items
    .filter((i) => i.filename !== '.' && i.filename !== '..')
    .map((i) => ({
      name: i.filename,
      path: (dir.replace(/\/$/, '') || '') + '/' + i.filename,
      isDir: isDirMode(i.attrs.mode || 0),
      isLink: isLinkMode(i.attrs.mode || 0),
      size: i.attrs.size || 0,
      mtime: (i.attrs.mtime || 0) * 1000,
      mode: i.attrs.mode || 0,
      hidden: i.filename.startsWith('.')
    }));
}

/** Листинг каталога через sudo (SFTP-сессия не даёт root-доступ). */
async function sudoList(sessionId, dir) {
  const target = dir || '/';
  const r = await sudoExec(sessionId,
    `LC_ALL=C ls -lan --time-style=+%s -- ${shellQuote(target)} 2>/dev/null || LC_ALL=C ls -lan -- ${shellQuote(target)}`,
    null);
  if (r.code) throw new Error(r.stderr || 'sudo ls: код ' + r.code);
  const out = [];
  for (const line of String(r.stdout || '').split(String.fromCharCode(10))) {
    if (!line || /^total\s/.test(line)) continue;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 6) continue;
    const mode = parts[0];
    if (!/^[-dlbcps]/.test(mode)) continue;
    const size = Number(parts[4]) || 0;
    const mtime = /^\d+$/.test(parts[5]) ? Number(parts[5]) * 1000 : 0;
    let name = parts.slice(6).join(' ');
    if (mode[0] === 'l') name = name.split(' -> ')[0];
    if (!name || name === '.' || name === '..') continue;
    out.push({
      name,
      path: (target.replace(/\/$/, '') || '') + '/' + name,
      isDir: mode[0] === 'd',
      isLink: mode[0] === 'l',
      size,
      mtime,
      mode: 0,
      hidden: name.startsWith('.')
    });
  }
  return out;
}

async function sftpResolve(sessionId, p) {
  const s = getSession(sessionId);
  if (!p || p === '~') return s.home;
  if (p.startsWith('~')) return s.home + p.slice(1);
  if (!p.startsWith('/')) return path.posix.join(await pRealpath(s.sftp, '.'), p);
  return p;
}

async function sftpStatPath(sessionId, p) {
  const s = getSession(sessionId);
  const st = await pStat(s.sftp, await sftpResolve(sessionId, p));
  return { size: st.size, mtime: st.mtime * 1000, isDir: isDirMode(st.mode), mode: st.mode };
}

async function sftpReadText(sessionId, p, max = 8 * 1024 * 1024, encoding = 'auto') {
  const s = getSession(sessionId);
  const full = await sftpResolve(sessionId, p);
  const st = await pStat(s.sftp, full);
  if (st.size > max) throw new Error('Файл слишком большой для редактора');
  const buf = await pReadFile(s.sftp, full);
  const dec = textcodec.decode(buf, encoding);
  return { text: dec.text, size: st.size, mtime: st.mtime * 1000, encoding: dec.encoding };
}

async function sftpReadBinary(sessionId, p) {
  const s = getSession(sessionId);
  const full = await sftpResolve(sessionId, p);
  return pReadFile(s.sftp, full);
}

async function sftpWriteText(sessionId, p, text, encoding = 'utf-8') {
  const s = getSession(sessionId);
  const full = await sftpResolve(sessionId, p);
  let mode = 0o644;
  try { mode = (await pStat(s.sftp, full)).mode; } catch (_) {}
  await pWriteFile(s.sftp, full, textcodec.encode(text, encoding));
  try { await pChmod(s.sftp, full, mode & 0o777); } catch (_) {}
  const st = await pStat(s.sftp, full);
  return { mtime: st.mtime * 1000, size: st.size };
}

async function mkdirpSftp(sftp, p) {
  const parts = p.split('/').filter(Boolean);
  let cur = p.startsWith('/') ? '' : '.';
  for (const part of parts) {
    cur = cur === '/' ? '/' + part : cur + '/' + part;
    try {
      await pMkdir(sftp, cur);
    } catch (_) {
      try {
        const st = await pStat(sftp, cur);
        if (!isDirMode(st.mode)) throw new Error('Не удалось создать каталог ' + cur);
      } catch (e2) {
        if (e2.message && e2.message.startsWith('Не удалось')) throw e2;
        throw new Error('Не удалось создать каталог ' + cur);
      }
    }
  }
}

async function sftpMkdir(sessionId, dir) {
  const s = getSession(sessionId);
  const full = await sftpResolve(sessionId, dir);
  await mkdirpSftp(s.sftp, full);
  return full;
}

async function sftpRemove(sessionId, paths) {
  const s = getSession(sessionId);
  const errors = [];
  const walk = async (p) => {
    const st = await pStat(s.sftp, p);
    if (isDirMode(st.mode)) {
      const items = await pReadDir(s.sftp, p);
      for (const it of items) await walk(p + '/' + it.filename);
      await pRmdir(s.sftp, p);
    } else {
      await pUnlink(s.sftp, p);
    }
  };
  for (const p of paths) {
    try { await walk(await sftpResolve(sessionId, p)); } catch (e) { errors.push({ path: p, error: e.message }); }
  }
  return { errors };
}

async function sftpRename(sessionId, from, to) {
  const s = getSession(sessionId);
  await pRename(s.sftp, await sftpResolve(sessionId, from), await sftpResolve(sessionId, to));
  return to;
}

async function putFile(sessionId, localPath, remotePath) {
  const s = getSession(sessionId);
  await new Promise((res, rej) => s.sftp.fastPut(localPath, remotePath, (e) => (e ? rej(e) : res())));
  return true;
}

async function remoteTreeSize(sftp, p) {
  try {
    const st = await pStat(sftp, p);
    if (!isDirMode(st.mode)) return st.size || 0;
    let sum = 0;
    for (const it of await pReadDir(sftp, p)) sum += await remoteTreeSize(sftp, p + '/' + it.filename);
    return sum;
  } catch (_) { return 0; }
}

async function upload(sessionId, localPaths, remoteDir, opts = {}) {
  const s = getSession(sessionId);
  const rdir = await sftpResolve(sessionId, remoteDir);
  try { await mkdirpSftp(s.sftp, rdir); } catch (_) {}
  const items = [];
  for (const lp of localPaths) items.push({ lp, rp: rdir.replace(/\/$/, '') + '/' + path.basename(lp) });
  let totalBytes = 0;
  for (const it of items) totalBytes += await require('./fsops').treeSize(it.lp);
  let base = 0;
  let files = 0;
  const errors = [];
  const put = async (lp, rp) => {
    if (opts.token && opts.token.cancelled) throw new Error('CANCELLED');
    const st = await fsp.lstat(lp);
    if (st.isDirectory()) {
      try { await pMkdir(s.sftp, rp); } catch (_) {}
      for (const f of await fsp.readdir(lp)) await put(path.join(lp, f), rp + '/' + f);
    } else {
      let done = 0;
      await new Promise((res, rej) => {
        s.sftp.fastPut(lp, rp, { step: (transferred) => {
          if (opts.onProgress) opts.onProgress({ name: path.basename(lp), bytes: base + transferred, totalBytes, files, filesTotal: items.length });
        } }, (e) => (e ? rej(e) : res()));
      });
      base += st.size; files++;
      if (opts.token && opts.token.cancelled) throw new Error('CANCELLED');
    }
  };
  for (const it of items) {
    try { await put(it.lp, it.rp); } catch (e) { if (e.message === 'CANCELLED') break; errors.push({ path: it.lp, error: e.message }); }
    if (opts.token && opts.token.cancelled) break;
  }
  return { errors, files, totalBytes, cancelled: !!(opts.token && opts.token.cancelled) };
}

async function download(sessionId, remotePaths, localDir, opts = {}) {
  const s = getSession(sessionId);
  const items = [];
  for (const rp of remotePaths) items.push({ rp: await sftpResolve(sessionId, rp), lp: path.join(localDir, path.posix.basename(rp)) });
  let totalBytes = 0;
  for (const it of items) totalBytes += await remoteTreeSize(s.sftp, it.rp);
  let base = 0;
  let files = 0;
  const errors = [];
  const get = async (rp, lp) => {
    if (opts.token && opts.token.cancelled) throw new Error('CANCELLED');
    const st = await pStat(s.sftp, rp);
    if (isDirMode(st.mode)) {
      await fsp.mkdir(lp, { recursive: true });
      for (const it of await pReadDir(s.sftp, rp)) await get(rp + '/' + it.filename, path.join(lp, it.filename));
    } else {
      await fsp.mkdir(path.dirname(lp), { recursive: true });
      await new Promise((res, rej) => {
        s.sftp.fastGet(rp, lp, { step: (transferred) => {
          if (opts.onProgress) opts.onProgress({ name: path.posix.basename(rp), bytes: base + transferred, totalBytes, files, filesTotal: items.length });
        } }, (e) => (e ? rej(e) : res()));
      });
      base += st.size; files++;
      if (opts.token && opts.token.cancelled) throw new Error('CANCELLED');
    }
  };
  for (const it of items) {
    try { await get(it.rp, it.lp); } catch (e) { if (e.message === 'CANCELLED') break; errors.push({ path: it.rp, error: e.message }); }
    if (opts.token && opts.token.cancelled) break;
  }
  return { errors, files, totalBytes, cancelled: !!(opts.token && opts.token.cancelled) };
}

/** Execute a command in the remote shell, returns {stdout, stderr, code} */
function sftpExec(sessionId, command, cwd) {
  const s = getSession(sessionId);
  const wrapped = cwd ? `cd ${shellQuote(cwd)} && ${command}` : command;
  return new Promise((resolve) => {
    s.client.exec(wrapped, { pty: false }, (err, stream) => {
      if (err) return resolve({ stdout: '', stderr: err.message, code: 1 });
      let out = '';
      let errOut = '';
      stream.on('data', (d) => { out += d.toString('utf8'); });
      stream.stderr.on('data', (d) => { errOut += d.toString('utf8'); });
      stream.on('close', (code) => resolve({ stdout: out, stderr: errOut, code: code == null ? 0 : code }));
    });
  });
}

/** Copy remote paths to another remote dir (same or different session) */
async function remoteCopy(srcSessionId, remotePaths, destDir, destSessionId, onProgress, destName, token) {
  const src = getSession(srcSessionId);
  const dst = getSession(destSessionId || srcSessionId);
  const rdir = await sftpResolve(destSessionId || srcSessionId, destDir);
  let totalBytes = 0;
  for (const rp of remotePaths) totalBytes += await remoteTreeSize(src.sftp, await sftpResolve(srcSessionId, rp));
  let base = 0;
  let files = 0;
  const errors = [];
  const copyOne = async (from, to) => {
    if (token && token.cancelled) throw new Error('CANCELLED');
    const st = await pStat(src.sftp, from);
    if (isDirMode(st.mode)) {
      try { await pMkdir(dst.sftp, to); } catch (_) {}
      for (const it of await pReadDir(src.sftp, from)) await copyOne(from + '/' + it.filename, to + '/' + it.filename);
      return;
    }
    await new Promise((resolve, reject) => {
      const rs = src.sftp.createReadStream(from);
      const ws = dst.sftp.createWriteStream(to);
      if (token) { token.streams.push(rs, ws); }
      let sent = 0;
      rs.on('data', (c) => {
        if (token && token.cancelled) { try { rs.destroy(); ws.destroy(); } catch (_) {} return; }
        sent += c.length;
        if (onProgress) onProgress({ name: path.posix.basename(from), bytes: base + sent, totalBytes, files, filesTotal: remotePaths.length });
      });
      rs.on('error', reject);
      ws.on('error', reject);
      ws.on('close', resolve);
      rs.pipe(ws);
    });
    base += st.size;
    files++;
  };
  for (const rp of remotePaths) {
    const full = await sftpResolve(srcSessionId, rp);
    if (token && token.cancelled) break;
    try {
      const name = (destName && remotePaths.length === 1) ? String(destName) : path.posix.basename(full);
      const to = rdir.replace(/\/$/, '') + '/' + name;
      if (to === full) continue;
      await copyOne(full, to);
    } catch (e) {
      if (e.message === 'CANCELLED') break;
      errors.push({ path: rp, error: e.message });
    }
  }
  return { files, errors, totalBytes, cancelled: !!(token && token.cancelled) };
}

/** Execute a command with sudo (password is kept in memory for the session) */
function sudoExec(sessionId, command, cwd, password) {
  const s = getSession(sessionId);
  const pass = password || s.sudoPassword || '';
  const full = `${cwd ? 'cd ' + shellQuote(cwd) + ' && ' : ''}printf '%s\\n' ${shellQuote(pass)} | sudo -S -p '' bash -lc ${shellQuote(command)}`;
  return new Promise((resolve) => {
    s.client.exec(full, { pty: false }, (err, stream) => {
      if (err) return resolve({ stdout: '', stderr: err.message, code: 1 });
      let out = '';
      let errOut = '';
      stream.on('data', (d) => { out += d.toString('utf8'); });
      stream.stderr.on('data', (d) => { errOut += d.toString('utf8'); });
      stream.on('close', (code) => {
        const filtered = errOut.replace(/^\[sudo\].*$/gm, '').trim();
        resolve({ stdout: out, stderr: filtered, code: code == null ? 0 : code });
      });
    });
  });
}

/** Write a file as root through sudo tee */
function sudoWriteFile(sessionId, remotePath, buffer, password) {
  const s = getSession(sessionId);
  const pass = password || s.sudoPassword || '';
  const tmp = `/tmp/.rootpane-write-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    s.sftp.writeFile(tmp, buffer, async (upErr) => {
      if (upErr) return reject(upErr);
      try {
        // пароль подаётся только в sudo, содержимое читается tee из временного файла
        const r = await sudoExec(sessionId, `tee -- ${shellQuote(remotePath)} < ${shellQuote(tmp)} > /dev/null`, null, pass);
        if (r.code) throw new Error(r.stderr || 'sudo tee: код ' + r.code);
        try { await new Promise((res) => s.sftp.unlink(tmp, () => res(null))); } catch (_) {}
        resolve({ bytes: buffer.length });
      } catch (e) {
        try { s.sftp.unlink(tmp, () => {}); } catch (_) {}
        reject(e);
      }
    });
  });
}

async function sudoRemove(sessionId, paths) {
  const list = paths.map(shellQuote).join(' ');
  const r = await sudoExec(sessionId, `rm -rf -- ${list}`, null);
  if (r.code) throw new Error(r.stderr || 'sudo rm: код ' + r.code);
  return { removed: paths.length };
}

async function sudoMkdir(sessionId, dir) {
  const r = await sudoExec(sessionId, `mkdir -p -- ${shellQuote(dir)}`, null);
  if (r.code) throw new Error(r.stderr || 'sudo mkdir: код ' + r.code);
  return dir;
}

async function sudoRename(sessionId, from, to) {
  const r = await sudoExec(sessionId, `mv -f -- ${shellQuote(from)} ${shellQuote(to)}`, null);
  if (r.code) throw new Error(r.stderr || 'sudo mv: код ' + r.code);
  return to;
}

/** Чтение файла под root в бинарном виде (base64, без потерь кодировки). */
async function sudoReadBuffer(sessionId, path) {
  const r = await sudoExec(sessionId, `base64 -- ${shellQuote(path)}`, null);
  if (r.code) throw new Error(r.stderr || 'sudo base64: код ' + r.code);
  return Buffer.from(String(r.stdout || '').replace(/\s+/g, ''), 'base64');
}

async function sudoRead(sessionId, path) {
  const r = await sudoExec(sessionId, `cat -- ${shellQuote(path)}`, null);
  if (r.code) throw new Error(r.stderr || 'sudo cat: код ' + r.code);
  return r.stdout;
}

function shellQuote(s) {
  return "'" + String(s).replace(/'/g, `'\\''`) + "'";
}

/** Open an interactive SSH shell; returns session id */

function maybeAutoSudo(ses, chunk) {
  const pwd = ses && ses.sudoPassword;
  if (!pwd) return false;
  const now = Date.now();
  if (ses.sudoGuard && now - ses.sudoGuard < 2000) return false;
  const text = String(chunk || '');
  const ask = text.indexOf('[sudo] password') !== -1
    || text.indexOf('[sudo] пароль') !== -1
    || text.indexOf('sudo: a password is required') !== -1
    || text.indexOf('sudo: требуется пароль') !== -1
    || text.indexOf('sudo: no tty present') !== -1;
  if (!ask) return false;
  ses.sudoGuard = now;
  setTimeout(() => { try { ses.stream.write(pwd + String.fromCharCode(10)); } catch (_) {} }, 120);
  return true;
}

async function shellOpen(connInput) {
  const { client, conn } = await connect(connInput, {});
  const id = 'term_' + (++seq);
  const stream = await new Promise((resolve, reject) => {
    client.shell({ term: 'xterm-256color', cols: 120, rows: 32 }, (err, st) => (err ? reject(err) : resolve(st)));
  });
  const ses = { id, client, stream, conn, backlog: [] };
  shellSessions.set(id, ses);
  // склеиваем вывод в окно 8 мс: меньше IPC-вызовов и заметно ровнее терминал
  let outBuf = '';
  let outTimer = null;
  const flushOut = () => {
    outTimer = null;
    if (!outBuf) return;
    const chunk = outBuf;
    outBuf = '';
    if (ses.onData) ses.onData(chunk);
    else { ses.backlog.push(chunk); if (ses.backlog.length > 200) ses.backlog.shift(); }
  };
  stream.on('data', (d) => {
    const s = d.toString('utf8');
    maybeAutoSudo(ses, s);
    outBuf += s;
    if (!outTimer) outTimer = setTimeout(flushOut, 8);
  });
  const close = () => {
    if (outTimer) { clearTimeout(outTimer); flushOut(); }
    shellSessions.delete(id);
    try { sftpSessions.delete('shell:' + id); } catch (_) {}
    if (ses.onClose) ses.onClose();
  };
  client.on('close', close);
  stream.on('close', close);
  client.on('error', () => {});
  return { id, conn: { id: conn.id, name: conn.name, host: conn.host, user: conn.user, port: conn.port } };
}

function shellWrite(id, data) {
  const s = shellSessions.get(id);
  if (s) s.stream.write(data);
}

function shellResize(id, cols, rows) {
  const s = shellSessions.get(id);
  if (s) { try { s.stream.setWindow(rows, cols, 0, 0); } catch (_) {} }
}

function shellClose(id) {
  const s = shellSessions.get(id);
  if (s) { try { s.stream.end(); } catch (_) {} try { s.client.end(); } catch (_) {} shellSessions.delete(id); }
}

function sftpClose(id) {
  const s = sftpSessions.get(id);
  if (s) { try { s.client.end(); } catch (_) {} sftpSessions.delete(id); }
}

function closeAll() {
  for (const id of [...shellSessions.keys()]) shellClose(id);
  for (const id of [...sftpSessions.keys()]) sftpClose(id);
}


/** chmod / chown for remote paths (optionally through sudo). */
async function chmodPath(sessionId, paths, mode, opts = {}) {
  const cmd = (paths || []).map((p) => `chmod ${mode} -- ${shellQuote(p)}`).join(' && ');
  return opts.sudo ? sudoExec(sessionId, cmd, opts.cwd || null, opts.password) : sftpExec(sessionId, cmd, opts.cwd || null);
}

async function chownPath(sessionId, paths, owner, opts = {}) {
  const cmd = (paths || []).map((p) => `chown ${owner} -- ${shellQuote(p)}`).join(' && ');
  return opts.sudo ? sudoExec(sessionId, cmd, opts.cwd || null, opts.password) : sftpExec(sessionId, cmd, opts.cwd || null);
}

/** bash-like completion over SFTP */
async function ensureHelperSftp(sessionId) {
  const sh = shellSessions.get(sessionId);
  if (!sh || !sh.client) return null;
  const key = 'shell:' + sessionId;
  const existing = sftpSessions.get(key);
  if (existing) return existing;
  if (sh.helperPromise) return sh.helperPromise;
  sh.helperPromise = new Promise((resolve) => {
    try {
      sh.client.sftp(async (err, sftp) => {
        if (err || !sftp) { resolve(null); return; }
        let home = '/';
        try { home = await new Promise((res) => sftp.realpath('.', (e, p) => res(e ? '/' : p))); } catch (_) {}
        const ses = { id: key, sftp, conn: sh.conn, home, client: sh.client, helper: true };
        sftpSessions.set(key, ses);
        resolve(ses);
      });
    } catch (_) { resolve(null); }
  });
  return sh.helperPromise;
}

function execOnShell(sessionId, command) {
  const sh = shellSessions.get(sessionId);
  if (!sh || !sh.client) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      sh.client.exec(command, { pty: false }, (err, stream) => {
        if (err) return resolve({ stdout: '', stderr: err.message, code: 1 });
        let out = '', errOut = '';
        stream.on('data', (d) => { out += d.toString('utf8'); });
        stream.stderr.on('data', (d) => { errOut += d.toString('utf8'); });
        stream.on('close', (code) => resolve({ stdout: out, stderr: errOut, code: code == null ? 0 : code }));
      });
    } catch (e) { resolve({ stdout: '', stderr: String(e && e.message || e), code: 1 }); }
  });
}

async function getHome(sessionId) {
  const sh = shellSessions.get(sessionId);
  if (sh && sh.homeDir) return sh.homeDir;
  if (sh) {
    const hr = await execOnShell(sessionId, 'printf %s "$HOME"');
    if (hr && hr.code === 0 && hr.stdout.trim()) { sh.homeDir = hr.stdout.trim(); return sh.homeDir; }
  }
  const ses = sftpSessions.get(sessionId);
  if (ses && ses.home) return ses.home;
  return '/';
}

async function complete(sessionId, cwd, prefix, home) {
  const raw = String(prefix || '');
  const cacheKey = sessionId + '|' + String(cwd || '') + '|' + raw;
  const hit = completeCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 800) return hit.items;
  const cut = Math.max(raw.lastIndexOf('/'));
  const dirPart = cut >= 0 ? raw.slice(0, cut + 1) : '';
  const base = cut >= 0 ? raw.slice(cut + 1) : raw;
  const sh = shellSessions.get(sessionId);
  const needHome = !home && (String(cwd || '~') === '~' || String(cwd || '').startsWith('~/'));
  if (sh && !sh.homeDir && needHome) {
    const hr = await execOnShell(sessionId, 'printf %s "$HOME"');
    if (hr && hr.code === 0 && hr.stdout.trim()) sh.homeDir = hr.stdout.trim();
  }
  let useId = sessionId;
  let helper = null;
  if (!sh && !sftpSessions.get(useId)) {
    helper = await ensureHelperSftp(sessionId);
    if (helper) useId = helper.id;
  }
  const homeDir = home || (sh && sh.homeDir) || (helper && helper.home) || (sftpSessions.get(useId) && sftpSessions.get(useId).home) || '/';
  let baseCwd = String(cwd || '~');
  if (baseCwd === '~') baseCwd = homeDir;
  else if (baseCwd.startsWith('~/')) baseCwd = homeDir + baseCwd.slice(1);
  const dir = dirPart.startsWith('/') ? dirPart : `${baseCwd.replace(/\/?$/, '/')}${dirPart}`;
  const dkey = sessionId + '|' + dir;
  const dc = dirListCache.get(dkey);
  let items = dc && Date.now() - dc.at < 2500 ? dc.items : null;
  if (!items) {
    // для интерактивной SSH-сессии листинг через exec на том же соединении — один RTT вместо SFTP-канала
    if (sh) {
      try {
        const r = await execOnShell(sessionId, `LC_ALL=C ls -1ap -- ${shellQuote(dir)}`);
        if (r && !r.code) {
          items = String(r.stdout || '').split(String.fromCharCode(10)).filter(Boolean)
            .filter((n) => n !== './' && n !== '../')
            .map((n) => ({ name: n.replace(/\/$/, ''), isDir: n.endsWith('/') }));
        }
      } catch (_) {}
    }
    if (!items) {
      try { items = await sftpList(useId, dir); } catch (_) { items = null; }
    }
  }
  if (items) {
    if (dirListCache.size > 40) dirListCache.clear();
    dirListCache.set(dkey, { at: Date.now(), items });
  }
  items = items || [];
  const low = base.toLowerCase();
  const out = [];
  for (const it of items) {
    if (!it.name.toLowerCase().startsWith(low)) continue;
    out.push({ name: it.name, path: dirPart + it.name, isDir: !!it.isDir });
    if (out.length >= 200) break;
  }
  out.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
  if (completeCache.size > 80) completeCache.clear();
  completeCache.set(cacheKey, { at: Date.now(), items: out });
  return out;
}

module.exports = {
  connect, resolveConnection, sftpConnect, sftpClose, sftpList, sudoList, sftpResolve, sftpStatPath, sftpReadText,
  sftpReadBinary,  sftpWriteText, sftpMkdir, sftpRemove, sftpRename, upload, download, putFile, remoteCopy, sftpExec, shellOpen, shellWrite,
  sudoExec, sudoWriteFile, sudoRemove, sudoMkdir, sudoRename, sudoRead, sudoReadBuffer,
  chmodPath, chownPath, complete, newTransfer, cancelTransfer, ensureHelperSftp, execOnShell, getHome,
  shellResize, shellClose, closeAll, shellSessions, sftpSessions, maybeAutoSudo,
  getShellSession: (id) => shellSessions.get(id), getSftpSession: (id) => sftpSessions.get(id)
};
