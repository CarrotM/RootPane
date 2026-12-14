'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, clipboard, protocol, net, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { execFile, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { Readable } = require('stream');
const { spawn } = require('child_process');

function spawnDetachedShell(commandLine) {
  try {
    const child = spawn(commandLine, { detached: true, stdio: 'ignore', cwd: os.homedir(), shell: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch (_) { return false; }
}

function spawnDetached(bin, args) {
  try {
    const shell = /\.(cmd|bat)$/i.test(bin);
    const child = spawn(bin, args, { detached: true, stdio: 'ignore', cwd: os.homedir(), shell });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch (_) { return false; }
}

const store = require('./store');
const fsops = require('./fsops');
const archive = require('./archive');
const vfs = require('./vfs');
const ssh = require('./ssh');
const sshconfig = require('./sshconfig');
const netdrive = require('./netdrive');
const platform = require('./platform');
const syncthing = require('./syncthing');
const localshell = require('./localshell');
const office = require('./office');
const updater = require('./updater');

const isDev = !app.isPackaged;
if (process.env.FZ_USER_DATA) { try { app.setPath('userData', process.env.FZ_USER_DATA); } catch (_) {} }
let win = null;

app.setAppUserModelId('dev.rootpane.app');
protocol.registerSchemesAsPrivileged([
  { scheme: 'fzfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } }
]);
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

const MEDIA_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.avif': 'image/avif', '.tif': 'image/tiff',
  '.tiff': 'image/tiff', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime', '.avi': 'video/x-msvideo', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/opus',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8'
};

function registerMediaProtocol() {
  protocol.handle('fzfile', async (req) => {
    try {
      const u = new URL(req.url);
      let p = decodeURIComponent(u.pathname);
      if (/^\/[A-Za-z]:[\\/]/.test(p)) p = p.slice(1);
      if (path.sep === '/' && p.startsWith('//')) p = p.slice(1); // posix: fzfile:////Users/...
      p = p.replace(/\//g, path.sep);
      const st = await fsp.stat(p);
      if (!st.isFile()) return new Response('not found', { status: 404 });
      const mime = MEDIA_MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
      const range = req.headers.get('range');
      if (range && /bytes=(\d*)-(\d*)/.test(range)) {
        const m = range.match(/bytes=(\d*)-(\d*)/);
        let start = m[1] ? parseInt(m[1], 10) : 0;
        let end = m[2] ? parseInt(m[2], 10) : st.size - 1;
        if (isNaN(start)) start = 0;
        if (isNaN(end) || end >= st.size) end = st.size - 1;
        if (start > end) return new Response('range', { status: 416 });
        const stream = fs.createReadStream(p, { start, end });
        return new Response(Readable.toWeb(stream), {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${st.size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
          }
        });
      }
      const stream = fs.createReadStream(p);
      return new Response(Readable.toWeb(stream), {
        status: 200,
        headers: { 'Content-Type': mime, 'Content-Length': String(st.size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }
      });
    } catch (e) {
      return new Response('error: ' + e.message, { status: 404 });
    }
  });
}


/** HEIC/HEIF: конвертируем в JPEG, иначе Chromium не покажет картинку. */
async function previewImageFile(uri) {
  const file = await vfs.tempLocal(uri);
  const ext = path.extname(file).toLowerCase();
  if (!['.heic', '.heif'].includes(ext)) return file;
  const out = path.join(os.tmpdir(), 'rootpane-' + Date.now() + '.jpg');
  try {
    const img = nativeImage.createFromPath(file);
    if (img && !img.isEmpty()) { fs.writeFileSync(out, img.toJPEG(90)); return out; }
  } catch (_) {}
  const tries = [
    ['sips', ['-s', 'format', 'jpeg', file, '--out', out]],
    ['magick', [file + '[0]', out]],
    ['heif-convert', [file, out]],
    ['ffmpeg', ['-y', '-i', file, '-frames:v', '1', out]]
  ];
  for (const [bin, args] of tries) {
    try {
      execFileSync(bin, args, { stdio: 'ignore', timeout: 30000 });
      if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;
    } catch (_) {}
  }
  throw new Error('HEIC/HEIF не поддерживается системой — откройте файл внешним приложением');
}


async function installedApps() {
  const out = [];
  const push = (name, p) => { if (p) out.push({ name: String(name || '').trim() || p, path: p }); };
  try {
    if (process.platform === 'win32') {
      const roots = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], path.join(process.env.LOCALAPPDATA || '', 'Programs')].filter(Boolean);
      for (const root of roots) {
        const walk = async (dir, depth) => {
          if (depth > 2 || out.length > 400) return;
          let items = [];
          try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
          for (const it of items) {
            const full = path.join(dir, it.name);
            if (it.isDirectory()) await walk(full, depth + 1);
            else if (/\.exe$/i.test(it.name) && !/unins|setup|update/i.test(it.name)) push(it.name.replace(/\.exe$/i, ''), full);
          }
        };
        await walk(root, 0);
      }
      push('Блокнот', path.join(process.env.WINDIR || 'C:\Windows', 'notepad.exe'));
    } else if (process.platform === 'darwin') {
      for (const root of ['/Applications', '/System/Applications']) {
        try {
          for (const n of await fsp.readdir(root)) if (n.endsWith('.app')) push(n.replace(/\.app$/, ''), path.join(root, n));
        } catch (_) {}
      }
    } else {
      try {
        for (const f of await fsp.readdir('/usr/share/applications')) {
          if (!f.endsWith('.desktop')) continue;
          const txt = await fsp.readFile(path.join('/usr/share/applications', f), 'utf8').catch(() => '');
          const nm = /^Name=(.+)$/m.exec(txt);
          const ex = /^Exec=(.+)$/m.exec(txt);
          if (nm && ex) push(nm[1], ex[1].replace(/%[fFuUdDnNickvm]/g, '').trim());
        }
      } catch (_) {}
    }
  } catch (_) {}
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out.slice(0, 500);
}


const externalWatches = new Map();
function tokenizeCommand(cmd) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(cmd || '')))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

async function openInExternal(uri, command) {
  const src = await vfs.tempLocal(uri);
  const dir = path.join(os.homedir(), '.rootpane', 'external');
  await fsp.mkdir(dir, { recursive: true }).catch(() => {});
  const temp = path.join(dir, Date.now().toString(36) + '-' + path.basename(src));
  await fsp.copyFile(src, temp);
  const cmd = String(command || '').trim();
  if (!cmd) throw new Error('Не задана команда внешнего редактора');
  if (process.platform === 'darwin' && /\.app$/i.test(cmd)) {
spawnDetached('open', ['-a', cmd, temp]);
  } else {
    const parts = fs.existsSync(cmd) ? [cmd] : tokenizeCommand(cmd);
    if (!parts.length) throw new Error('Не задана команда внешнего редактора');
spawnDetached(parts[0], [...parts.slice(1), temp]);
  }
  let last = Date.now();
  externalWatches.set(temp, uri);
  try {
    fs.watchFile(temp, { interval: 700 }, (curr, prev) => {
      if (!curr || !curr.mtimeMs || curr.mtimeMs === prev.mtimeMs) return;
      if (Date.now() - last < 900) return;
      last = Date.now();
      send('external:changed', { uri, temp, name: path.basename(src) });
    });
  } catch (_) {}
  return temp;
}

function createWindow() {
  const bounds = store.get().windowBounds || { width: 1400, height: 900 };
  win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 980,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: store.get().theme === 'light' ? '#f4f5f7' : '#0e1014',
    title: 'RootPane',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  win.once('ready-to-show', () => win.show());
  if (process.env.FZ_DEBUG) {
    win.webContents.on('console-message', (_e, level, message, line, source) => {
      if (level >= 2) console.log('RENDERER[' + level + ']', message, source + ':' + line);
    });
  }
  win.on('maximize', () => win.webContents.send('win:state', { maximized: true }));
  win.on('unmaximize', () => win.webContents.send('win:state', { maximized: false }));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    const index = path.join(__dirname, '..', 'dist', 'index.html');
    if (fs.existsSync(index)) win.loadFile(index);
    else win.loadURL('data:text/html,<h2 style="font-family:sans-serif">Сборка не найдена. Запустите npm run build</h2>');
  }

  win.on('close', () => {
    if (!win.isMaximized() && !win.isMinimized()) {
      const b = win.getBounds();
      store.patch({ windowBounds: b });
    }
    store.save();
  });

  // screenshot mode for automated UI verification
  if (process.env.FZ_SCREENSHOT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          if (process.env.FZ_SHOT_JS) {
            try { const r = await win.webContents.executeJavaScript(process.env.FZ_SHOT_JS); if (r !== undefined) console.log('SHOT_JS_RESULT', typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { console.error('SHOT_JS_FAIL', e.message); }
            await new Promise((r) => setTimeout(r, 900));
          }
          const img = await win.webContents.capturePage();
          fs.writeFileSync(process.env.FZ_SCREENSHOT, img.toPNG());
          console.log('SCREENSHOT_SAVED', process.env.FZ_SCREENSHOT);
        } catch (e) { console.error('SCREENSHOT_FAIL', e); }
        setTimeout(() => app.quit(), 300);
      }, Number(process.env.FZ_SCREENSHOT_DELAY || 3500));
    });
  }
}

const send = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      let kind = e.kind || null;
      if (e.code === 'EACCES' || /EACCES|EPERM/.test(msg)) kind = 'perm';
      if (e.code === 'ENOENT') kind = 'notfound';
      if (/ARCHIVE_PASSWORD|password/i.test(msg)) kind = kind || 'password';
      return { ok: false, error: msg, kind, code: e.code };
    }
  });
}

app.whenReady().then(() => {
  // one-time migration from the old FZ SSH profile folder
  try {
    const fresh = app.getPath('userData');
    const old = path.join(app.getPath('appData'), 'FZ SSH');
    if (!fs.existsSync(path.join(fresh, 'config.json')) && fs.existsSync(path.join(old, 'config.json'))) {
      fs.mkdirSync(fresh, { recursive: true });
      for (const f of fs.readdirSync(old)) {
        if (f === 'Cache' || f === 'GPUCache' || f === 'Code Cache') continue;
        const src = path.join(old, f);
        const dst = path.join(fresh, f);
        try {
          if (fs.statSync(src).isDirectory()) fs.cpSync(src, dst, { recursive: true });
          else fs.copyFileSync(src, dst);
        } catch (_) {}
      }
    }
  } catch (_) {}

  registerMediaProtocol();
  const dataDir = store.init(app.getPath('userData'));
  console.log('RootPane data dir:', dataDir);

  createWindow();

  ipcMain.on('win:minimize', () => win && win.minimize());
  ipcMain.on('win:maximize', () => { if (!win) return; win.isMaximized() ? win.unmaximize() : win.maximize(); });
  ipcMain.on('win:close', () => win && win.close());
  handle('win:isMaximized', () => win && win.isMaximized());

  /* ---------------- app ---------------- */
  handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    platform: process.platform,
    supports: platform.capabilities(),
    home: os.homedir(),
    dataDir: store.dataDir,
    userData: app.getPath('userData'),
    sep: path.sep,
    special: {
      home: os.homedir(),
      desktop: app.getPath('desktop'),
      documents: app.getPath('documents'),
      downloads: app.getPath('downloads'),
      pictures: app.getPath('pictures'),
      music: app.getPath('music'),
      videos: app.getPath('videos'),
      temp: os.tmpdir()
    }
  }));
  handle('app:minimizeToTray', () => true);
  handle('app:installedApps', () => installedApps());
  handle('app:pickApp', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openFile'] });
    return r.canceled ? '' : r.filePaths[0];
  });
  handle('app:openLogs', () => shell.openPath(app.getPath('userData')));
  handle('app:copy', (text) => { clipboard.writeText(String(text == null ? '' : text)); return true; });
  handle('app:paste', () => clipboard.readText());
  handle('occt:wasm', async () => {
    const candidates = [
      path.join(process.resourcesPath || '', 'occt', 'occt-import-js.wasm'),
      path.join(__dirname, '..', 'node_modules', 'occt-import-js', 'dist', 'occt-import-js.wasm')
    ];
    for (const c of candidates) {
      try {
        const buf = await fsp.readFile(c);
        return buf.toString('base64');
      } catch (_) {}
    }
    throw new Error('occt-import-js.wasm не найден');
  });
  handle('format:php', async (text) => {
    const prettier = await import('prettier');
    const php = await import('@prettier/plugin-php/standalone');
    const plugin = php.default && php.default.parsers ? php.default : php;
    return prettier.format(String(text || ''), {
      parser: 'php',
      plugins: [plugin],
      printWidth: 120,
      tabWidth: 4,
      singleQuote: true
    });
  });

  /* ---------------- settings ---------------- */
  handle('settings:get', () => store.get());
  handle('settings:patch', (patch) => {
    const next = store.patch(patch);
    if (patch.theme) nativeTheme.themeSource = patch.theme === 'system' ? 'system' : patch.theme;
    return next;
  });
  handle('settings:setDataDir', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Папка для настроек и ключей (например, папка Syncthing)', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return store.adoptDataDir(r.filePaths[0]);
  });
  handle('settings:export', async () => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Экспорт настроек FZ SSH',
      defaultPath: path.join(app.getPath('documents'), `fzssh-backup-${new Date().toISOString().slice(0, 10)}.fzssh.json`),
      filters: [{ name: 'FZ SSH backup', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return null;
    return store.exportBundle(r.filePath);
  });
  handle('settings:exportTo', (p) => store.exportBundle(p));
  handle('settings:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Импорт настроек FZ SSH', properties: ['openFile'], filters: [{ name: 'FZ SSH backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const cfg = await store.importBundle(r.filePaths[0], 'merge');
    return cfg;
  });
  handle('settings:importFrom', (p, mode) => store.importBundle(p, mode));

  /* ---------------- dialogs ---------------- */
  handle('dialog:openFolder', async (opts = {}) => {
    const r = await dialog.showOpenDialog(win, { title: opts.title || 'Выбор папки', defaultPath: opts.defaultPath, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('dialog:openFile', async (opts = {}) => {
    const r = await dialog.showOpenDialog(win, { title: opts.title || 'Выбор файла', defaultPath: opts.defaultPath, properties: opts.multi ? ['openFile', 'multiSelections'] : ['openFile'], filters: opts.filters });
    return r.canceled ? null : (opts.multi ? r.filePaths : r.filePaths[0]);
  });
  handle('dialog:saveFile', async (opts = {}) => {
    const r = await dialog.showSaveDialog(win, { title: opts.title || 'Сохранить как', defaultPath: opts.defaultPath, filters: opts.filters });
    return r.canceled ? null : r.filePath;
  });
  handle('dialog:message', async (opts = {}) => {
    const r = await dialog.showMessageBox(win, {
      type: opts.type || 'question',
      title: opts.title || 'FZ SSH',
      message: opts.message || '',
      detail: opts.detail || '',
      buttons: opts.buttons || ['OK', 'Отмена'],
      defaultId: 0,
      cancelId: (opts.buttons || ['OK', 'Отмена']).length - 1
    });
    return r.response;
  });

  /* ---------------- connections ---------------- */
  handle('conn:save', (c) => store.addConnection(c));
  handle('conn:delete', (id) => { store.removeConnection(id); return true; });
  handle('conn:test', async (c) => {
    const r = await ssh.connect(c, { timeout: 12000 });
    try { r.client.end(); } catch (_) {}
    return { ok: true, auth: r.authUsed };
  });
  handle('conn:list', () => store.get().connections);
  handle('bookmark:add', (b) => store.addBookmark(b));
  handle('bookmark:update', (id, patch) => store.updateBookmark(id, patch));
  handle('bookmark:remove', (id) => { store.removeBookmark(id); return true; });
  handle('template:save', (t, scope) => store.saveTemplate(t, scope));
  handle('template:delete', (id, scope) => store.removeTemplate(id, scope));

  /* ---------------- filesystem / vfs ---------------- */
  handle('fs:list', async (uri, opts) => JSON.stringify(await vfs.list(uri, opts)));
  handle('fs:drives', () => fsops.drives());
  handle('fs:stat', (uri) => vfs.stat(uri));
  handle('fs:detect', (uri) => vfs.detect(uri));
  handle('doc:preview', async (uri) => office.preview(await vfs.tempLocal(uri)));
  handle('fs:mkdir', (uri, name) => vfs.mkdir(uri, name));
  handle('fs:rename', (uri, newName) => vfs.rename(uri, newName));
  handle('fs:delete', (uris, opts) => vfs.remove(uris, opts));
  handle('fs:readText', (uri, max, encoding) => vfs.readText(uri, max, encoding));
  handle('fs:readBinary', async (uri) => {
    const r = await vfs.readBinary(uri);
    return { base64: r.buffer.toString('base64'), size: r.size };
  });
  handle('fs:readChunk', async (uri, offset, length) => {
    const r = await vfs.readChunk(uri, offset, length);
    return { base64: r.data.toString('base64'), size: r.size, eof: r.eof };
  });
  handle('fs:tempLocal', (uri) => vfs.tempLocal(uri));
  handle('fs:previewImage', (uri) => previewImageFile(uri));
  handle('fs:writeText', (uri, text, encoding) => vfs.writeText(uri, text, encoding));
  handle('fs:writeChunk', ({ uri, offset, oldLength, text, encoding }) => vfs.writeChunk(uri, offset, oldLength, text, encoding));
  handle('fs:readChunkText', (uri, offset, length, encoding, align) => vfs.readChunkText(uri, offset, length, encoding, align));
  handle('fs:open', (uri) => vfs.openExternal(uri));
  handle('fs:openWith', async ({ uri, command }) => openInExternal(uri, command));
  handle('fs:externalApply', async ({ uri, temp }) => {
    const text = await fsp.readFile(temp, 'utf8');
    await vfs.writeText(uri, text, 'utf8');
    try { fs.unwatchFile(temp); } catch (_) {}
    externalWatches.delete(temp);
    return true;
  });
  handle('fs:reveal', (uri) => { const d = vfs.parse(uri); return fsops.revealPath(d.path); });
  handle('fs:search', (uri, query, opts) => vfs.search(uri, query, opts));
  handle('fs:space', (uri) => vfs.space(uri));
  handle('fs:parent', (uri) => vfs.parent(uri));
  handle('fs:join', (uri, name) => vfs.join(uri, name));
  handle('fs:display', (uri) => vfs.displayPath(uri));
  handle('fs:home', () => os.homedir());
  handle('fs:transfer', async ({ uris, destUri, mode, policy, opId, destName }) => {
    const res = await vfs.transfer({
      uris, destUri, mode, policy, opId, destName,
      onProgress: (p) => send('op:progress', { opId, ...p })
    });
    return res;
  });
  handle('fs:copyLocalTo', async ({ uris, destDir, policy, opId }) => {
    return fsops.copy(uris, destDir, { policy, opId, onProgress: (p) => send('op:progress', { opId, ...p }) });
  });
  handle('fs:cancel', (opId) => { fsops.cancelOp(opId); try { ssh.cancelTransfer(opId); } catch (_) {} return true; });

  /* ---------------- archives ---------------- */
  handle('arc:create', async ({ destUri, uris, format, password, level, opId }) => {
    return vfs.createArchive({ destUri, uris, format, password, level });
  });
  handle('arc:extract', async ({ archiveUri, entries, destUri, password, opId }) => {
    return vfs.extractArchive({ archiveUri, entries, destUri, password, opId });
  });
  handle('arc:test', async (uri) => {
    const d = vfs.parse(uri);
    if (d.kind !== 'local') throw new Error('Доступно только для локальных файлов');
    return archive.test(d.path);
  });
  handle('arc:info', async (uri) => {
    const d = vfs.parse(uri);
    if (d.kind !== 'local') throw new Error('Доступно только для локальных файлов');
    const list = await archive.rawList(d.path);
    return { count: list.length, size: list.reduce((a, b) => a + b.size, 0) };
  });

  /* ---------------- ssh / sftp ---------------- */
  handle('ssh:config', () => sshconfig.parseConfig());
  handle('ssh:keys', () => sshconfig.listKeys());
  handle('ssh:readPub', async (keyPath) => {
    const pub = keyPath + '.pub';
    if (fs.existsSync(pub)) return fs.readFileSync(pub, 'utf8');
    return new Promise((resolve, reject) => {
      execFile('ssh-keygen', ['-y', '-f', keyPath], { windowsHide: true }, (e, out) => (e ? reject(e) : resolve(out)));
    });
  });
  handle('ssh:generateKey', async ({ name, comment, passphrase }) => {
    const dir = store.keysDir();
    const file = path.join(dir, name || 'id_ed25519');
    if (fs.existsSync(file)) throw new Error('Ключ уже существует: ' + file);
    const bin = process.platform === 'win32' ? 'C:\\Windows\\System32\\OpenSSH\\ssh-keygen.exe' : 'ssh-keygen';
    await new Promise((resolve, reject) => {
      execFile(bin, ['-t', 'ed25519', '-f', file, '-N', passphrase || '', '-C', comment || 'fzssh@' + os.hostname(), '-q'], { windowsHide: true }, (e, o, s) => (e ? reject(new Error(s || e.message)) : resolve()));
    });
    return { path: file, pub: fs.readFileSync(file + '.pub', 'utf8') };
  });
  handle('ssh:importKey', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Импорт SSH-ключа', properties: ['openFile'] });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    const dst = path.join(store.keysDir(), path.basename(src));
    await fsp.copyFile(src, dst);
    try { await fsp.chmod(dst, 0o600); } catch (_) {}
    return { path: dst };
  });
  handle('ssh:installKey', async ({ connectionId, pubKey }) => {
    const conn = store.get().connections.find((c) => c.id === connectionId);
    if (!conn) throw new Error('Профиль не найден');
    const c = await ssh.connect({ ...conn, auth: 'password' }, { timeout: 15000 });
    const key = String(pubKey || '').trim();
    if (!key) throw new Error('Публичный ключ пуст');
    const cmd = [
      'mkdir -p ~/.ssh',
      'chmod 700 ~/.ssh',
      `grep -qF ${shq(key)} ~/.ssh/authorized_keys 2>/dev/null || echo ${shq(key)} >> ~/.ssh/authorized_keys`,
      'chmod 600 ~/.ssh/authorized_keys'
    ].join(' && ');
    await new Promise((resolve, reject) => {
      c.client.exec(cmd, (e, stream) => {
        if (e) return reject(e);
        stream.on('close', resolve);
        stream.resume();
      });
    });
    c.client.end();
    return true;
  });
  handle('ssh:sftpConnect', async (conn) => {
    const res = await ssh.sftpConnect(conn);
    const ses = ssh.getSftpSession(res.id);
    if (ses && conn && conn.sudoPassword) ses.sudoPassword = conn.sudoPassword;
    if (ses) ses.onClose = () => send('sftp:closed', { id: res.id });
    return res;
  });
  handle('ssh:sftpClose', (id) => { ssh.sftpClose(id); return true; });
  handle('ssh:exec', async ({ sessionId, command, cwd }) => ssh.sftpExec(sessionId, command, cwd));
  handle('ssh:execOnce', async ({ connectionId, command }) => {
    const { client } = await ssh.connect(connectionId, {});
    return new Promise((resolve) => {
      client.exec(command, (e, stream) => {
        if (e) { client.end(); return resolve({ stdout: '', stderr: e.message, code: 1 }); }
        let out = ''; let err = '';
        stream.on('data', (d) => { out += d.toString(); });
        stream.stderr.on('data', (d) => { err += d.toString(); });
        stream.on('close', (code) => { client.end(); resolve({ stdout: out, stderr: err, code: code || 0 }); });
      });
    });
  });
  handle('ssh:shellOpen', async (conn) => {
    const res = await ssh.shellOpen(conn);
    const ses = ssh.getShellSession(res.id);
    if (ses && conn && conn.sudoPassword) ses.sudoPassword = conn.sudoPassword;
    if (ses) {
      ses.onData = (data) => send('term:data', { id: res.id, data });
      ses.onClose = () => send('term:closed', { id: res.id });
      if (ses.backlog.length) { send('term:data', { id: res.id, data: ses.backlog.join('') }); ses.backlog = []; }
    }
    return res;
  });
  handle('ssh:shellWrite', (id, data) => { ssh.shellWrite(id, data); return true; });
  // быстрый путь для каждого нажатия клавиши: без invoke/ответа
  ipcMain.on('ssh:shellWriteFast', (_e, id, data) => { try { ssh.shellWrite(id, data); } catch (_) {} });
  handle('ssh:shellResize', (id, cols, rows) => { ssh.shellResize(id, cols, rows); return true; });
  handle('ssh:shellClose', (id) => { ssh.shellClose(id); return true; });
  handle('ssh:shellData', (id) => ssh.shellSessions.get(id) ? true : false);

  /* ---------------- sudo (SFTP, Linux) ---------------- */
  handle('ssh:sudoSet', ({ sessionId, password }) => {
    const s = ssh.getSftpSession(sessionId);
    if (!s) throw new Error('SFTP-сессия не активна');
    s.sudoPassword = password || '';
    return true;
  });
  handle('ssh:sudoState', (sessionId) => {
    const s = ssh.getSftpSession(sessionId);
    return !!(s && s.sudoPassword);
  });
  handle('ssh:sudoDrop', (sessionId) => {
    const s = ssh.getSftpSession(sessionId);
    if (s) s.sudoPassword = '';
    return true;
  });
  handle('ssh:sudoExec', ({ sessionId, command, cwd }) => ssh.sudoExec(sessionId, command, cwd));
  handle('ssh:sudoWrite', ({ sessionId, path: p, text, encoding }) => ssh.sudoWriteFile(sessionId, p, require('./textcodec').encode(text, encoding || 'utf-8')));
  handle('ssh:sudoRemove', ({ sessionId, paths }) => ssh.sudoRemove(sessionId, paths));
  handle('ssh:sudoMkdir', ({ sessionId, path: p }) => ssh.sudoMkdir(sessionId, p));
  handle('ssh:sudoRename', ({ sessionId, from, to }) => ssh.sudoRename(sessionId, from, to));
  handle('ssh:sudoRead', ({ sessionId, path: p }) => ssh.sudoRead(sessionId, p));

  /* ---------------- remote extras ---------------- */
  handle('ssh:complete', async (opts) => {
    const { sessionId, connection, cwd, prefix } = opts || {};
    if (ssh.shellSessions.get(sessionId)) return ssh.complete(sessionId, cwd, prefix);
    let ses = ssh.sftpSessions.get(sessionId);
    if (!ses && connection) ses = [...ssh.sftpSessions.values()].find((x) => x.conn && x.conn.id === connection.id);
    if (!ses) {
      if (!connection) return [];
      const r = await ssh.sftpConnect(connection);
      ses = ssh.sftpSessions.get(r.id);
      if (ses) ses.onClose = () => send('sftp:closed', { id: r.id });
    }
    if (!ses) return [];
    return ssh.complete(ses.id, cwd, prefix, ses.home);
  });
  handle('ssh:home', (id) => ssh.getHome(id));
  handle('ssh:chmod', (opts) => ssh.chmodPath(opts.sessionId, opts.paths, opts.mode, opts));
  handle('ssh:chown', (opts) => ssh.chownPath(opts.sessionId, opts.paths, opts.owner, opts));

  /* ---------------- local PowerShell ---------------- */
  handle('local:start', ({ cwd }) => {
    const r = localshell.start({ cwd });
    const ses = localshell.sessions.get(r.id);
    if (ses) {
      ses.onData = (d) => send('local:data', { id: r.id, data: d });
      ses.onClose = () => send('local:closed', { id: r.id });
    }
    return r;
  });
  handle('local:write', (id, data) => localshell.write(id, data));
  ipcMain.on('local:writeFast', (_e, id, data) => { try { localshell.write(id, data); } catch (_) {} });
  handle('local:interrupt', (id) => localshell.interrupt(id));
  handle('local:run', (opts) => localshell.run(opts));
  handle('local:complete', (opts) => localshell.complete(opts));
  handle('local:close', (id) => localshell.close(id));

  /* ---------------- Syncthing ---------------- */
  handle('syncthing:status', () => syncthing.status(store.get().syncthing));
  handle('syncthing:test', (cfg) => syncthing.status(cfg || store.get().syncthing).then((r) => ({ version: r.version, id: r.short, devices: r.devices.length, folders: r.folders.length })));

  /* ---------------- network drives ---------------- */
  handle('net:list', () => netdrive.list());
  handle('net:map', (opts) => netdrive.map(opts));
  handle('net:reconnect', (opts) => netdrive.reconnect(opts));
  handle('net:unmap', (letter) => netdrive.unmap(letter));

  /* ---------------- updates ---------------- */
  updater.setEmitter((p) => send('updater:event', p));
  handle('updater:check', () => updater.check());
  handle('updater:install', (info) => updater.install(info));
  handle('updater:version', () => app.getVersion());

  /* ---------------- misc ---------------- */
  handle('shell:openExternal', (url) => { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw new Error('bad url'); shell.openExternal(url); return true; });
  handle('term:localOpen', () => {
    const cwd = os.homedir();
    if (process.platform === 'win32') { shell.openPath(process.env.COMSPEC || 'cmd.exe'); return true; }
    if (process.platform === 'darwin') { spawnDetached('open', ['-a', 'Terminal', cwd]); return true; }
    const term = process.env.TERMINAL || 'x-terminal-emulator';
    for (const t of [term, 'x-terminal-emulator', 'gnome-terminal', 'konsole', 'xfce4-terminal', 'xterm']) {
      if (spawnDetached(t, ['--working-directory', cwd])) return true;
    }
    return false;
  });

  store.onExternal = () => {
    try {
      const w = win || BrowserWindow.getAllWindows()[0];
      if (w) w.webContents.send('settings:external');
    } catch (_) {}
  };

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

function shq(s) { return `'${String(s).replace(/'/g, `'\\''`)}'`; }

app.on('window-all-closed', () => {
  ssh.closeAll();
  localshell.closeAll();
  if (process.platform !== 'darwin') app.quit();
});
app.on('before-quit', () => { try { ssh.closeAll(); } catch (_) {} try { localshell.closeAll(); } catch (_) {} });
