'use strict';
/**
 * Проверка и установка обновлений по GitHub Releases.
 *
 * Работает без electron-updater: сам сравнивает версии, выбирает файл под
 * текущую платформу/архитектуру, скачивает с прогрессом и ставит.
 * Windows — NSIS silent, macOS — dmg (монтирование + копирование в /Applications),
 * Linux — замена текущего AppImage.
 */
const { app, shell } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const REPO = 'CarrotM/RootPane';
let onEvent = () => {};
let downloadAbort = null;

function setEmitter(fn) { onEvent = typeof fn === 'function' ? fn : () => {}; }
function emit(payload) { try { onEvent(payload); } catch (_) {} }

function parseVer(v) {
  return String(v || '').replace(/^v/i, '').split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
}
function isNewer(remote, current) {
  const a = parseVer(remote);
  const b = parseVer(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'RootPane-Updater',
      Accept: 'application/vnd.github+json'
    }
  });
  if (!res.ok) throw new Error('GitHub API: ' + res.status);
  return res.json();
}

function assetFor(platform, arch, assets) {
  const name = (a) => String(a.name || '');
  if (platform === 'win32') {
    return assets.find((a) => /^RootPane-Setup-.*\.exe$/i.test(name(a)) && !/ia32|arm/i.test(name(a)))
      || assets.find((a) => /\.exe$/i.test(name(a)));
  }
  if (platform === 'darwin') {
    const a = arch === 'arm64' ? 'arm64' : 'x64';
    return assets.find((x) => new RegExp('^RootPane-.*-' + a + '\\.dmg$', 'i').test(name(x)))
      || assets.find((x) => new RegExp('-' + a + '\\.zip$', 'i').test(name(x)));
  }
  if (platform === 'linux') {
    return assets.find((x) => /\.AppImage$/i.test(name(x)) && /x86_64|amd64/i.test(name(x)))
      || assets.find((x) => /\.AppImage$/i.test(name(x)))
      || assets.find((x) => /\.deb$/i.test(name(x)));
  }
  return null;
}

async function check({ includePrerelease = false } = {}) {
  emit({ status: 'checking' });
  const releases = await fetchJson(`https://api.github.com/repos/${REPO}/releases?per_page=10`);
  const list = (Array.isArray(releases) ? releases : []).filter((r) => !r.draft && (includePrerelease || !r.prerelease));
  if (!list.length) { emit({ status: 'none' }); return { available: false }; }

  const current = app.getVersion();
  let rel = null;
  for (const r of list) {
    if (isNewer(r.tag_name, current)) { rel = r; break; }
  }
  if (!rel) {
    const latest = list[0];
    emit({ status: 'none', current, latest: String(latest.tag_name || '').replace(/^v/i, '') });
    return { available: false, current, latest: String(latest.tag_name || '').replace(/^v/i, '') };
  }

  const version = String(rel.tag_name || '').replace(/^v/i, '');
  const asset = assetFor(process.platform, process.arch, rel.assets || []);
  if (!asset) {
    emit({ status: 'error', error: 'В релизе v' + version + ' нет файла для ' + process.platform + '/' + process.arch });
    return { available: false, error: 'no asset' };
  }

  const info = {
    available: true,
    version,
    current,
    name: rel.name || ('RootPane ' + version),
    notes: String(rel.body || '').slice(0, 6000),
    publishedAt: rel.published_at,
    asset: { name: asset.name, size: asset.size, url: asset.browser_download_url }
  };
  emit({ status: 'available', ...info });
  return info;
}

async function downloadAsset(asset, onProgress) {
  const dir = path.join(app.getPath('temp'), 'rootpane-update');
  await fsp.mkdir(dir, { recursive: true });
  const dest = path.join(dir, asset.name);
  const res = await fetch(asset.url, { headers: { 'User-Agent': 'RootPane-Updater' } });
  if (!res.ok) throw new Error('Скачивание: HTTP ' + res.status);
  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  const out = fs.createWriteStream(dest);
  let loaded = 0;
  try {
    for await (const chunk of res.body) {
      loaded += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (total) onProgress(loaded, total);
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (total && loaded < total) throw new Error('Файл скачан не полностью');
  return dest;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout);
    });
  });
}

async function installMac(dmg) {
  const mnt = await fsp.mkdtemp(path.join(os.tmpdir(), 'rp-dmg-'));
  let mounted = false;
  try {
    await run('hdiutil', ['attach', dmg, '-nobrowse', '-quiet', '-mountpoint', mnt]);
    mounted = true;
    const entries = await fsp.readdir(mnt);
    const appName = entries.find((n) => n.endsWith('.app')) || 'RootPane.app';
    const src = path.join(mnt, appName);
    const dst = path.join('/Applications', appName);
    await run('ditto', [src, dst]);
    emit({ status: 'installing' });
    await run('hdiutil', ['detach', mnt, '-quiet']).catch(() => {});
    mounted = false;
    await run('open', [dst]).catch(() => {});
    app.exit(0);
  } catch (e) {
    // нет прав на /Applications — открываем dmg, пользователь завершит установку сам
    await shell.openPath(dmg).catch(() => {});
    emit({ status: 'ready', path: dmg, error: e.message });
  } finally {
    if (mounted) await run('hdiutil', ['detach', mnt, '-quiet']).catch(() => {});
    try { await fsp.rmdir(mnt); } catch (_) {}
  }
}

async function installFile(file) {
  emit({ status: 'installing', path: file });
  if (process.platform === 'win32') {
    const exe = app.getPath('exe');
    const child = spawn(file, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => app.exit(0));
    child.on('exit', () => {
      // после тихой установки запускаем новую версию
      try { spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); } catch (_) {}
      app.exit(0);
    });
    setTimeout(() => { try { spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); } catch (_) {} app.exit(0); }, 180000);
    return;
  }
  if (process.platform === 'darwin') {
    if (/\.dmg$/i.test(file)) return installMac(file);
    // zip: распаковать и подменить бандл
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rp-zip-'));
    await run('ditto', ['-x', '-k', file, dir]);
    const entries = await fsp.readdir(dir);
    const appName = entries.find((n) => n.endsWith('.app'));
    if (!appName) throw new Error('В архиве нет RootPane.app');
    await run('ditto', [path.join(dir, appName), path.join('/Applications', appName)]);
    await run('open', [path.join('/Applications', appName)]).catch(() => {});
    app.exit(0);
    return;
  }
  // Linux: заменяем текущий AppImage
  const current = process.env.APPIMAGE;
  if (current && fs.existsSync(current)) {
    const backup = current + '.old';
    try { fs.renameSync(current, backup); } catch (_) {}
    await fsp.copyFile(file, current);
    await fsp.chmod(current, 0o755);
    spawn(current, [], { detached: true, stdio: 'ignore' }).unref();
    app.exit(0);
    return;
  }
  await shell.openPath(file);
  emit({ status: 'ready', path: file });
}

async function install(info) {
  try {
    if (!info || !info.asset || !info.asset.url) throw new Error('Не выбрано обновление');
    emit({ status: 'downloading', version: info.version, loaded: 0, total: info.asset.size || 0 });
    const file = await downloadAsset(info.asset, (loaded, total) => {
      emit({ status: 'downloading', version: info.version, loaded, total });
    });
    await installFile(file);
    return { ok: true, file };
  } catch (e) {
    emit({ status: 'error', error: e.message || String(e) });
    return { ok: false, error: e.message || String(e) };
  }
}

module.exports = { setEmitter, check, install, isNewer };
