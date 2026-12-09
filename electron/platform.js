'use strict';
/**
 * Единая точка знаний о платформе: пути, объёмы, локальный шелл, 7-Zip, права.
 * Всё, что зависит от ОС, должно жить здесь — иначе Windows-ветки протекают в Linux/macOS.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
const isLinux = process.platform === 'linux';

function say(platform) {
  if (platform === 'win32') return { powershell: true, posix: false, netDrive: true, chmodLocal: true, chownLocal: false };
  // на posix chmod/chown настоящие; net use — только Windows
  return { powershell: false, posix: true, netDrive: false, chmodLocal: true, chownLocal: true };
}

/** Локальный терминал: оболочка по умолчанию для платформы. */
function localShell(platform = process.platform) {
  if (platform === 'win32') {
    return { bin: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-Command', '-'], flavor: 'powershell', name: 'PowerShell' };
  }
  const shellPath = process.env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  const name = path.basename(shellPath);
  // без -i: шелл читает команды со stdin, не печатает собственный prompt
  // (интерфейс рисует приглашение сам, маркер каталога приходит из printf)
  return { bin: shellPath, args: [], flavor: 'posix', name };
}

/** Кандидаты на 7-Zip: сначала упакованный, потом системные пути платформы. */
function sevenZipCandidates(platform = process.platform, resourcesPath = process.resourcesPath) {
  const out = [];
  const bundled = resourcesPath ? path.join(resourcesPath, '7zip') : '';
  if (platform === 'win32') {
    if (bundled) out.push(path.join(bundled, '7z.exe'));
    out.push(path.join(__dirname, '..', 'resources', '7zip', '7z.exe'));
    out.push('C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe', '7z.exe', '7z');
  } else if (platform === 'darwin') {
    if (bundled) out.push(path.join(bundled, '7zz'), path.join(bundled, '7z'));
    out.push('/opt/homebrew/bin/7zz', '/opt/homebrew/bin/7z', '/usr/local/bin/7zz', '/usr/local/bin/7z', '/usr/bin/7zz', '/usr/bin/7z', '7zz', '7z');
  } else {
    if (bundled) out.push(path.join(bundled, '7zz'), path.join(bundled, '7z'));
    out.push('/usr/bin/7zz', '/usr/bin/7z', '/usr/local/bin/7z', '/snap/bin/7z', '7zz', '7z');
  }
  return out;
}

/** Первый работающий 7-Zip или null: вызывающий код обязан дать понятную ошибку. */
function sevenZip(platform = process.platform) {
  for (const c of sevenZipCandidates(platform)) {
    try {
      if (!c.includes('/') && !/[\\]/.test(c)) return c; // имя из PATH — проверит execFile
      if (fs.existsSync(c)) return c;
    } catch (_) {}
  }
  return null;
}

function statfs(p) {
  try {
    const s = fs.statfsSync(p);
    return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch (_) { return { total: 0, free: 0 }; }
}

function mountPointsLinux() {
  const out = [];
  try {
    const txt = fs.readFileSync('/proc/mounts', 'utf8');
    for (const line of txt.split('\n')) {
      const [dev, mp, fstype] = line.split(/\s+/);
      if (!mp || !dev) continue;
      if (!['ext4', 'ext3', 'xfs', 'btrfs', 'vfat', 'ntfs', 'ntfs3', 'fuseblk', 'exfat', 'zfs', 'f2fs'].includes(fstype)) continue;
      if (mp.startsWith('/snap') || mp.startsWith('/var/lib') || mp === '/') continue;
      out.push(mp);
    }
  } catch (_) {}
  return [...new Set(out)];
}

/** Диски/точки монтирования для сайдбара. */
function drives(platform = process.platform) {
  const out = [];
  if (platform === 'win32') {
    for (const l of 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('')) {
      const root = `${l}:\\`;
      try {
        if (!fs.existsSync(root)) continue;
        const { total, free } = statfs(root);
        out.push({ letter: l, path: root, label: '', total, free, kind: 'fixed' });
      } catch (_) {}
    }
    return out;
  }

  const root = '/';
  const r = statfs(root);
  out.push({ letter: '/', path: root, label: platform === 'darwin' ? 'Macintosh HD' : 'Root', total: r.total, free: r.free, kind: 'fixed' });

  if (platform === 'darwin') {
    try {
      for (const name of fs.readdirSync('/Volumes')) {
        const p = path.join('/Volumes', name);
        try { if (!fs.statSync(p).isDirectory()) continue; } catch (_) { continue; }
        const s = statfs(p);
        out.push({ letter: name.slice(0, 1).toUpperCase(), path: p, label: name, total: s.total, free: s.free, kind: 'removable' });
      }
    } catch (_) {}
    return out;
  }

  for (const mp of [...mountPointsLinux(), '/mnt', '/media', '/run/media']) {
    try {
      if (!fs.existsSync(mp) || mp === '/') continue;
      const s = statfs(mp);
      out.push({ letter: path.basename(mp).slice(0, 1).toUpperCase() || 'M', path: mp, label: path.basename(mp) || mp, total: s.total, free: s.free, kind: 'removable' });
    } catch (_) {}
  }
  try {
    if (fs.existsSync('/home')) out.push({ letter: 'H', path: '/home', label: 'home', ...statfs('/home'), kind: 'fixed' });
  } catch (_) {}
  return out;
}

function capabilities(platform = process.platform) {
  const s = say(platform);
  const shell = localShell(platform);
  return {
    platform,
    platformName: platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : 'Linux',
    ...s,
    shellName: shell.name,
    sevenZip: sevenZip(platform),
    trash: true
  };
}

module.exports = { isWin, isMac, isLinux, localShell, sevenZip, sevenZipCandidates, drives, capabilities, statfs };
