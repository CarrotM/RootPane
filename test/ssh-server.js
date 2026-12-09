'use strict';
/* Local test SSH/SFTP server for verifying FZ SSH without touching production hosts. */
const { Server } = require('ssh2');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, 'sftp-root'));
const PORT = Number(process.argv[3] || 2222);
const HOSTKEY = path.join(__dirname, 'hostkey');
if (!fs.existsSync(ROOT)) fs.mkdirSync(ROOT, { recursive: true });
if (!fs.existsSync(HOSTKEY)) {
  require('child_process').execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', HOSTKEY, '-N', '', '-q'], { stdio: 'ignore' });
}

const BASH = 'C:\\Program Files\\Git\\bin\\bash.exe';
const mapPath = (vp) => {
  const p = String(vp || '/').replace(/\\/g, '/');
  return path.join(ROOT, path.posix.normalize(p));
};
const vpath = (real) => {
  const rel = path.relative(ROOT, real).replace(/\\/g, '/');
  return '/' + (rel === '' ? '' : rel);
};

function handleSftp(sftp) {
  const handles = new Map();
  let next = 1;
  const add = (obj) => { const id = next++; handles.set(id, obj); return Buffer.from(String(id)); };
  const get = (buf) => handles.get(Number(buf.toString()));

  sftp.on('OPEN', (reqid, filename, flags, attrs) => {
    const full = mapPath(filename);
    const mode = attrs && attrs.mode ? attrs.mode : 0o644;
    try {
      const fd = fs.openSync(full, flags & 2 ? 'w+' : flags & 8 ? 'a' : 'r', mode);
      sftp.handle(reqid, add({ fd, full }));
    } catch (e) { sftp.status(reqid, 2); }
  });
  sftp.on('READ', (reqid, handle, offset, length) => {
    const h = get(handle);
    if (!h) return sftp.status(reqid, 4);
    const buf = Buffer.alloc(length);
    try {
      const n = fs.readSync(h.fd, buf, 0, length, offset);
      sftp.data(reqid, buf.slice(0, n));
    } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('WRITE', (reqid, handle, offset, data) => {
    const h = get(handle);
    if (!h) return sftp.status(reqid, 4);
    try { fs.writeSync(h.fd, data, 0, data.length, offset); sftp.status(reqid, 0); } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('CLOSE', (reqid, handle) => {
    const h = get(handle);
    if (h && h.fd != null) { try { fs.closeSync(h.fd); } catch (e) {} }
    handles.delete(Number(handle.toString()));
    sftp.status(reqid, 0);
  });
  const statToAttrs = (st) => ({ mode: st.mode, uid: 0, gid: 0, size: st.size, atime: Math.floor(st.atimeMs / 1000), mtime: Math.floor(st.mtimeMs / 1000) });
  sftp.on('LSTAT', (reqid, p) => {
    try { sftp.attrs(reqid, statToAttrs(fs.lstatSync(mapPath(p)))); } catch (e) { sftp.status(reqid, 2); }
  });
  sftp.on('STAT', (reqid, p) => {
    try { sftp.attrs(reqid, statToAttrs(fs.statSync(mapPath(p)))); } catch (e) { sftp.status(reqid, 2); }
  });
  sftp.on('FSTAT', (reqid, handle) => {
    const h = get(handle);
    try { sftp.attrs(reqid, statToAttrs(fs.fstatSync(h.fd))); } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('OPENDIR', (reqid, p) => {
    try {
      const full = mapPath(p);
      if (!fs.statSync(full).isDirectory()) return sftp.status(reqid, 2);
      sftp.handle(reqid, add({ dir: full, entries: null }));
    } catch (e) { sftp.status(reqid, 2); }
  });
  sftp.on('READDIR', (reqid, handle) => {
    const h = get(handle);
    if (!h) return sftp.status(reqid, 4);
    try {
      if (!h.entries) h.entries = fs.readdirSync(h.dir).map((name) => {
        const st = fs.lstatSync(path.join(h.dir, name));
        return { filename: name, longname: name, attrs: statToAttrs(st) };
      });
      if (!h.entries.length) return sftp.status(reqid, 1);
      sftp.name(reqid, h.entries);
      h.entries = [];
    } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('REALPATH', (reqid, p) => {
    const full = p === '.' ? ROOT : mapPath(p);
    try {
      const real = fs.existsSync(full) ? fs.realpathSync(full) : full;
      sftp.name(reqid, [{ filename: vpath(real), longname: vpath(real), attrs: {} }]);
    } catch (e) { sftp.name(reqid, [{ filename: '/', longname: '/', attrs: {} }]); }
  });
  sftp.on('MKDIR', (reqid, p) => {
    try { fs.mkdirSync(mapPath(p)); sftp.status(reqid, 0); } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('RMDIR', (reqid, p) => {
    try { fs.rmdirSync(mapPath(p)); sftp.status(reqid, 0); } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('REMOVE', (reqid, p) => {
    try { fs.unlinkSync(mapPath(p)); sftp.status(reqid, 0); } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('RENAME', (reqid, from, to) => {
    try { fs.renameSync(mapPath(from), mapPath(to)); sftp.status(reqid, 0); } catch (e) { sftp.status(reqid, 4); }
  });
  sftp.on('SETSTAT', (reqid) => sftp.status(reqid, 0));
  sftp.on('FSETSTAT', (reqid) => sftp.status(reqid, 0));
}

function rewriteCd(cmd) {
  return String(cmd).replace(/cd '(\/[^']*)'/g, (m, p) => `cd '${mapPath(p)}'`);
}

new Server({ hostKeys: [fs.readFileSync(HOSTKEY)] }, (client) => {
  client.on('authentication', (ctx) => {
    if (ctx.method === 'password' && ctx.username === 'tester' && ctx.password === 'secret') return ctx.accept();
    if (ctx.method === 'publickey' && ctx.username === 'tester') return ctx.accept();
    if (ctx.method === 'none') return ctx.reject(['password', 'publickey']);
    ctx.reject(['password', 'publickey']);
  });
  client.on('ready', () => {
    client.on('session', (accept) => {
      const session = accept();
      let stream = null;
      session.on('pty', (acceptPty) => acceptPty && acceptPty());
      session.on('window-change', (acceptWc) => acceptWc && acceptWc());
      session.on('shell', (acceptShell) => {
        stream = acceptShell();
        const CR = String.fromCharCode(13);
        const LF = String.fromCharCode(10);
        const ESC = String.fromCharCode(27);
        const BS = String.fromCharCode(8);
        stream.write(ESC + '[38;5;110mFZ SSH test shell' + ESC + '[0m (localhost)' + CR + LF + '$ ');
        let buf = '';
        const prompt = () => stream.write(CR + ESC + '[2K$ ');
        const runCmd = (cmd) => {
          if (!cmd.trim()) { stream.write('$ '); return; }
          const child = spawn(BASH, ['-lc', cmd], { cwd: ROOT, env: { ...process.env, TERM: 'xterm-256color' } });
          child.stdout.on('data', (d) => stream.write(d));
          child.stderr.on('data', (d) => stream.stderr.write(d));
          child.on('close', () => { try { stream.write('$ '); } catch (e) {} });
        };
        stream.on('data', (d) => {
          for (const ch of String(d)) {
            if (ch === String.fromCharCode(21)) { buf = ''; prompt(); }
            else if (ch === String.fromCharCode(127)) { if (buf) { buf = buf.slice(0, -1); stream.write(BS + ' ' + BS); } }
            else if (ch === CR || ch === LF) { stream.write(CR + LF); const c = buf; buf = ''; runCmd(c); }
            else if (ch === String.fromCharCode(9)) { /* completion is client-side */ }
            else { buf += ch; stream.write(ch); }
          }
        });
        stream.on('close', () => {});
      });
      session.on('exec', (acceptExec, rejectExec, info) => {
        stream = acceptExec();
        const child = spawn(BASH, ['-lc', rewriteCd(info.command)], { cwd: ROOT });
        child.stdout.on('data', (d) => stream.write(d));
        child.stderr.on('data', (d) => stream.stderr.write(d));
        child.on('close', (code) => { try { stream.exit(code || 0); } catch (e) {} try { stream.end(); } catch (e) {} });
        stream.on('close', () => { try { child.kill(); } catch (e) {} });
      });
      session.on('sftp', (acceptSftp) => handleSftp(acceptSftp()));
    });
  });
  client.on('error', () => {});
}).listen(PORT, '127.0.0.1', () => console.log('TEST SSH SERVER on 127.0.0.1:' + PORT + ' root=' + ROOT));
