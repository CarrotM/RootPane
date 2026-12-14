'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const sshDir = () => path.join(os.homedir(), '.ssh');
const expandHome = (p) => {
  if (!p) return p;
  let s = String(p).trim().replace(/^"|"$/g, '');
  if (s.startsWith('~/') || s.startsWith('~\\')) s = path.join(os.homedir(), s.slice(2));
  return s;
};

/** Parse ~/.ssh/config into a list of host records. Handles Match/Host wildcards, quotes, comments. */
function parseConfig() {
  const file = path.join(sshDir(), 'config');
  if (!fs.existsSync(file)) return { path: file, hosts: [], error: 'Файл ~/.ssh/config не найден' };
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  const hosts = [];
  let cur = null;
  for (let raw of lines) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\w+)\s+(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    let val = m[2].trim().replace(/^"(.*)"$/, '$1');
    if (key === 'host') {
      cur = null;
      const names = val.split(/\s+/).filter((n) => !/[*?!]/.test(n));
      if (names.length) {
        cur = { aliases: names, patterns: val, hostName: '', user: '', port: 22, identityFile: '', proxyJump: '', forwardAgent: false, extra: {} };
        hosts.push(cur);
      }
    } else if (cur) {
      if (key === 'hostname') cur.hostName = val;
      else if (key === 'user') cur.user = val;
      else if (key === 'port') cur.port = parseInt(val, 10) || 22;
      else if (key === 'identityfile') cur.identityFile = expandHome(val);
      else if (key === 'proxyjump') cur.proxyJump = val;
      else if (key === 'forwardagent') cur.forwardAgent = /yes/i.test(val);
      else cur.extra[key] = val;
    }
  }
  const out = [];
  for (const h of hosts) {
    for (const alias of h.aliases) {
      out.push({
        alias,
        name: alias,
        host: h.hostName || alias,
        user: h.user || '',
        port: h.port || 22,
        keyPath: h.identityFile || '',
        proxyJump: h.proxyJump || '',
        source: 'ssh_config',
        patterns: h.patterns
      });
    }
  }
  return { path: file, hosts: out };
}

/** Generic lookup by alias, returns effective options */
function resolveAlias(alias) {
  const { hosts } = parseConfig();
  const exact = hosts.find((h) => h.alias === alias);
  return exact || null;
}

/** Найти запись по реальному хосту/пользователю, не только по alias. */
function findByHost(host, user) {
  if (!host) return null;
  const { hosts } = parseConfig();
  const h = String(host).toLowerCase();
  const u = String(user || '').toLowerCase();
  const exact = hosts.find((r) => (String(r.host || '').toLowerCase() === h || String(r.alias || '').toLowerCase() === h) && (!u || !r.user || String(r.user).toLowerCase() === u));
  return exact || null;
}

function listKeys() {
  const dir = sshDir();
  const res = [];
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f === 'known_hosts' || f === 'config' || f.endsWith('.pub') || f === 'authorized_keys') continue;
      const full = path.join(dir, f);
      try {
        const st = fs.statSync(full);
        if (!st.isFile()) continue;
        const head = fs.readFileSync(full, { encoding: 'utf8', flag: 'r' }).slice(0, 200);
        if (!/PRIVATE KEY/.test(head)) continue;
        res.push({ name: f, path: full, size: st.size, mtime: st.mtimeMs, type: /OPENSSH/.test(head) ? 'openssh' : 'pem' });
      } catch (_) {}
    }
  } catch (_) {}
  return res;
}

function ensureKnownHosts() {
  const f = path.join(sshDir(), 'known_hosts');
  try { fs.mkdirSync(sshDir(), { recursive: true }); } catch (_) {}
  return f;
}

function appendKnownHost(host, port, keyType, base64key) {
  const f = ensureKnownHosts();
  const entry = port && Number(port) !== 22 ? `[${host}]:${port}` : host;
  try {
    const existing = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (existing.includes(`${entry} ${keyType} ${base64key}`)) return f;
    fs.appendFileSync(f, `${entry} ${keyType} ${base64key}\n`, 'utf8');
  } catch (_) {}
  return f;
}

module.exports = { parseConfig, resolveAlias, findByHost, listKeys, sshDir, expandHome, appendKnownHost, ensureKnownHosts };
