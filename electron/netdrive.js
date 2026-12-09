'use strict';
const { execFile } = require('child_process');
const { spawn } = require('child_process');

// Сетевые диски — механизм Windows (net use / WNet). На macOS и Linux монтирование
// делается средствами ОС (smb://, sshfs, autofs), поэтому честно сообщаем об этом.
function netDriveUnsupported() {
  if (process.platform === 'win32') return null;
  if (process.platform === 'darwin') {
    return new Error('Сетевые диски Windows недоступны на macOS. Подключайтесь через Finder → «Подключиться к серверу» (smb://, afp://) или через SFTP в RootPane.');
  }
  return new Error('Сетевые диски Windows недоступны в Linux. Используйте монтирование (mount.cifs, sshfs, gvfs) или SFTP в RootPane.');
}

function ps(script) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      windowsHide: true, timeout: 25000, maxBuffer: 8 * 1024 * 1024
    }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: (stderr || err.message || '').trim(), stdout: stdout || '' });
      resolve({ ok: true, stdout: stdout || '' });
    });
  });
}

async function list() {
  const bad = netDriveUnsupported(); if (bad) throw bad;
  const script = `$ErrorActionPreference='SilentlyContinue'; $n = Get-CimInstance Win32_NetworkConnection | Select-Object LocalName,RemoteName,UserName,ConnectionState | ForEach-Object { "NET|$($_.LocalName)|$($_.RemoteName)|$($_.UserName)|$($_.ConnectionState)" }; $d = Get-CimInstance Win32_LogicalDisk | ForEach-Object { "DISK|$($_.DeviceID)|$($_.VolumeName)|$($_.DriveType)|$($_.FileSystem)" }; $n; $d`;
  const r = await ps(script);
  const nets = [];
  const disks = [];
  if (r.ok) {
    for (const line of r.stdout.split(/\r?\n/)) {
      const p = line.split('|');
      if (p[0] === 'NET' && p[2]) nets.push({ letter: (p[1] || '').replace(':', ''), unc: p[2], user: p[3] || '', state: p[4] || '' });
      else if (p[0] === 'DISK' && p[1]) disks.push({ letter: p[1].replace(':', ''), label: p[2] || '', type: Number(p[3]) || 0, fs: p[4] || '' });
    }
  }
  return { network: nets, disks };
}

function netUse(args) {
  return new Promise((resolve) => {
    execFile('net', ['use', ...args], { windowsHide: true, timeout: 40000 }, (err, stdout, stderr) => {
      const out = ((stdout || '') + (stderr || '')).trim();
      if (err) return resolve({ ok: false, error: translateNetError(out) });
      resolve({ ok: true, output: out });
    });
  });
}

function translateNetError(s) {
  const map = [
    [/System error 67|Не найдена сетевая папка|network name cannot be found/i, 'Сетевой путь не найден. Проверьте имя сервера и общий ресурс.'],
    [/System error 5|Отказано в доступе|Access is denied/i, 'Отказано в доступе. Проверьте логин/пароль и права на ресурс.'],
    [/System error 53|Не найден сетевой путь/i, 'Компьютер не найден в сети.'],
    [/System error 1219|multiple connections|несколько подключений/i, 'К серверу уже есть подключение под другими учётными данными. Отключите существующее подключение и повторите.'],
    [/System error 1311|не удается открыть/i, 'Нет доступных сеансов входа к серверу.'],
    [/System error 85|уже используется|already in use/i, 'Этот диск уже используется. Выберите другую букву.'],
    [/System error 55|недоступен/i, 'Ресурс недоступен.'],
    [/System error 86|неверный пароль|password/i, 'Неверный пароль для сетевого ресурса.']
  ];
  for (const [re, msg] of map) if (re.test(s)) return msg + '\n' + s;
  return s || 'Неизвестная ошибка net use';
}

async function map({ unc, letter, user, password, persistent = true }) {
  if (!unc) return { ok: false, error: 'Не указан сетевой путь' };
  const L = letter ? String(letter).toUpperCase().replace(':', '') : '';
  const target = L ? L + ':' : unc;
  const args = [target, unc];
  if (password) args.push(password);
  if (user) args.push('/user:' + user);
  args.push(persistent ? '/persistent:yes' : '/persistent:no');

  const existing = await list().catch(() => ({ network: [] }));
  const sameLetter = existing.network.find((n) => n.letter === L);
  const server = String(unc).split(String.fromCharCode(92)).filter(Boolean)[0] || '';
  const uncRoot = String.fromCharCode(92, 92) + server;
  const sameServer = existing.network.find((n) => String(n.unc).toLowerCase().startsWith(uncRoot.toLowerCase()));

  // Windows refuses a second session with other credentials (1219/1311) and an
  // occupied drive letter (85): drop the stale connection first, then retry.
  if (sameLetter || (sameServer && user)) {
    if (sameLetter) await netUse([L + ':', '/delete', '/y']);
    if (server) await netUse([uncRoot, '/delete', '/y']);
  }

  let r = await netUse(args);
  if (!r.ok && /1219|1311|85|несколько подключений|multiple connections|уже используется|already in use|already exists/i.test(r.error || '')) {
    if (L) await netUse([L + ':', '/delete', '/y']);
    if (server) await netUse([uncRoot, '/delete', '/y']);
    r = await netUse(args);
  }
  return r;
}

/** Re-authenticate an existing mapped drive (Windows asked for credentials again). */
async function reconnect({ unc, letter, user, password, persistent = true }) {
  const L = letter ? String(letter).toUpperCase().replace(':', '') : '';
  if (L) await netUse([L + ':', '/delete', '/y']);
  if (unc) {
  const server = String(unc).split(String.fromCharCode(92)).filter(Boolean)[0] || '';
    if (server) await netUse([String.fromCharCode(92, 92) + server, '/delete', '/y']);
  }
  return map({ unc, letter: L, user, password, persistent });
}

async function unmap(letter) {
  const bad = netDriveUnsupported(); if (bad) throw bad;
  return netUse([`${String(letter).toUpperCase().replace(':', '')}:`, '/delete', '/y']);
}

async function connected() {
  return list();
}

module.exports = { map, unmap, list, connected, reconnect };
