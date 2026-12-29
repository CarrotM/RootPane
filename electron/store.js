'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');

const DEFAULTS = {
  version: 2,
  theme: 'dark',
  accent: '#5b9dff',
  ui: {
    showHidden: false,
    dirsFirst: true,
    sortBy: 'name',
    sortDir: 'asc',
    fontSize: 13,
    rowHeight: 28,
    showIcons: true,
    confirmDelete: true,
    useTrash: true,
    splitRatio: 0.5,
    showSidebar: true,
    terminalHeight: 300,
    dateFormat: 'short',
    layout: 'dual',
    restoreTabs: false,
    quickPanelOpen: true,
    sidebarWidth: 236,
    viewMode: 'both',
    viewModes: ['both', 'terminal', 'files']
  },
  editor: { fontSize: 13, wordWrap: true, tabSize: 4, autoSave: false, maxSizeMb: 12 },
  terminal: { fontSize: 13, fontFamily: 'Cascadia Mono, Consolas, monospace', cursorBlink: true, restore: true, sessions: [] },
  localTemplates: [],
  updates: { enabled: true, checkOnStart: true },
  viewer: { pageSizeKb: 256, csvHeader: true, csvDelimiter: 'auto' },
  external: { enabled: false, command: '', extensions: 'txt,md,log,conf,ini,json', rules: [] },
  sync: { folder: '' },
  language: 'ru',
  connections: [],
  templates: [],
  keys: {},
  bookmarks: [],
  connectionGroups: [],
  bookmarkGroups: [],
  lastTabs: { left: [], right: [] },
  syncthing: { enabled: false, url: 'http://127.0.0.1:8384', apiKey: '', refreshSec: 5 },
  knownHostsPolicy: 'accept',
  lastPaths: {}
};

function deepMerge(base, patch) {
  if (Array.isArray(patch)) return patch;
  if (patch && typeof patch === 'object') {
    const out = Object.assign({}, base && typeof base === 'object' ? base : {});
    for (const k of Object.keys(patch)) out[k] = deepMerge(out[k], patch[k]);
    return out;
  }
  return patch === undefined ? base : patch;
}

const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function normTemplate(t) {
  return {
    id: (t && t.id) || uid('t_'),
    name: (t && t.name) || '',
    command: (t && t.command) || '',
    group: (t && t.group) || '',
    hotkey: (t && t.hotkey) || '',
    autoSend: !(t && t.autoSend === false),
    emoji: (t && t.emoji) || ''
  };
}

class Store {
  constructor() {
    this.userData = null;
    this.dataDir = null;
    this.configPath = null;
    this.cache = null;
    this.lastSelfWrite = 0;
    this.watcher = null;
    this.onExternal = null;
  }

  init(userData) {
    this.userData = userData;
    let dir = userData;
    try {
      const ptr = JSON.parse(fs.readFileSync(path.join(userData, 'pointer.json'), 'utf8'));
      if (ptr && ptr.dataDir && fs.existsSync(ptr.dataDir)) dir = ptr.dataDir;
    } catch (_) {}
    this.setDataDir(dir, false);
    return this.dataDir;
  }

  setDataDir(dir, persistPointer = true) {
    fs.mkdirSync(dir, { recursive: true });
    this.dataDir = dir;
    this.configPath = path.join(dir, 'config.json');
    if (persistPointer && this.userData) {
      fs.writeFileSync(path.join(this.userData, 'pointer.json'), JSON.stringify({ dataDir: dir }, null, 2));
    }
    this.cache = null;
    this.load();
    this.watchConfig();
  }

  /** Следим за config.json: Syncthing может обновить файл на лету. */
  watchConfig() {
    if (this.watcher) { try { this.watcher.close(); } catch (_) {} this.watcher = null; }
    if (!this.configPath) return;
    let timer = null;
    try {
      const base = require('path').basename(this.configPath);
      this.watcher = fs.watch(this.dataDir, { persistent: false }, (ev, file) => {
        if (file && String(file) !== base) return;
        if (Date.now() - this.lastSelfWrite < 1200) return; // своё же сохранение
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          try {
            this.cache = null;
            this.load();
            if (this.onExternal) this.onExternal(this.cache);
          } catch (_) {}
        }, 350);
      });
      // config.json перезаписывается атомарно (tmp + rename) — следим за каталогом
      this.watcher.on('error', () => {});
    } catch (_) {}
  }

  /** Переключить папку данных на синхронизируемую (Syncthing): импорт, если там уже есть настройки. */
  async adoptDataDir(target) {
    const fsp = fs.promises;
    const os = require('os');
    const pathm = path;
    await fsp.mkdir(target, { recursive: true });
    const targetKeys = pathm.join(target, 'keys');
    await fsp.mkdir(targetKeys, { recursive: true });
    const remoteConfig = pathm.join(target, 'config.json');
    const hasRemote = await fsp.stat(remoteConfig).then((x) => x.isFile()).catch(() => false);
    const localKeysDir = this.keysDir();
    const localKeys = await fsp.readdir(localKeysDir).catch(() => []);
    const exists = async (f) => fsp.stat(f).then(() => true).catch(() => false);

    for (const f of localKeys) {
      const dst = pathm.join(targetKeys, f);
      if (!(await exists(dst))) await fsp.copyFile(pathm.join(localKeysDir, f), dst).catch(() => {});
    }

    if (hasRemote) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      await fsp.writeFile(pathm.join(target, `config.backup-${os.hostname()}-${stamp}.json`), JSON.stringify(this.get(), null, 2), 'utf8').catch(() => {});
      for (const f of await fsp.readdir(targetKeys).catch(() => [])) {
        const dst = pathm.join(localKeysDir, f);
        if (!(await exists(dst))) await fsp.copyFile(pathm.join(targetKeys, f), dst).catch(() => {});
      }
      this.setDataDir(target, true);
      this.patch({ sync: { folder: target } });
    } else {
      await fsp.writeFile(remoteConfig, JSON.stringify(this.get(), null, 2), 'utf8');
      this.setDataDir(target, true);
      this.patch({ sync: { folder: target } });
    }
    return { dataDir: target, imported: hasRemote, connections: (this.get().connections || []).length };
  }

  keysDir() {
    const d = path.join(this.dataDir, 'keys');
    try { fs.mkdirSync(d, { recursive: true }); } catch (_) {}
    return d;
  }

  load() {
    let data = {};
    try {
      if (fs.existsSync(this.configPath)) data = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
    } catch (e) {
      try { fs.copyFileSync(this.configPath, this.configPath + '.broken-' + Date.now()); } catch (_) {}
      data = {};
    }
    this.cache = deepMerge(DEFAULTS, data || {});
    try {
      let rawSecrets = null;
      try { rawSecrets = fs.readFileSync(this.secretsPath(), 'utf8'); } catch (_) {}
      if (!rawSecrets) {
        for (const old of [path.join(this.userData || '', 'local-secrets.json'), path.join(this.dataDir || '', 'local-secrets.json')]) {
          try { rawSecrets = fs.readFileSync(old, 'utf8'); break; } catch (_) {}
        }
      }
      const secrets = rawSecrets ? JSON.parse(rawSecrets) : null;
      if (secrets && typeof secrets.syncthingApiKey === 'string' && secrets.syncthingApiKey) {
        if (!this.cache.syncthing) this.cache.syncthing = { ...DEFAULTS.syncthing };
        this.cache.syncthing.apiKey = secrets.syncthingApiKey;
      } else if (this.cache?.syncthing?.apiKey) {
        fs.writeFileSync(this.secretsPath(), JSON.stringify({ syncthingApiKey: this.cache.syncthing.apiKey, keyPaths: {} }, null, 2), 'utf8');
      }
      if (secrets && secrets.keyPaths) {
        for (const c of (this.cache.connections || [])) {
          if (c && c.id && secrets.keyPaths[c.id]) c.keyPath = secrets.keyPaths[c.id];
        }
      }
    } catch (_) {}
    if (!Array.isArray(this.cache.connections)) this.cache.connections = [];
    if (!Array.isArray(this.cache.bookmarks)) this.cache.bookmarks = [];
    if (!Array.isArray(this.cache.templates)) this.cache.templates = [];
    // раньше группы были общими для избранного и SSH — переносим их в отдельный набор
    if (!Array.isArray(data.bookmarkGroups)) this.cache.bookmarkGroups = (this.cache.connectionGroups || []).map((g) => ({ ...g }));
    if (!this.cache.keys || typeof this.cache.keys !== 'object') this.cache.keys = {};
    if (!this.cache.syncthing) this.cache.syncthing = { ...DEFAULTS.syncthing };
    if (!this.cache.ui.layout) this.cache.ui.layout = 'dual';
    if (!this.cache.lastTabs || typeof this.cache.lastTabs !== 'object') this.cache.lastTabs = { left: [], right: [] };
    this.cache.templates = this.cache.templates.map(normTemplate);
    for (const c of this.cache.connections) {
      if (!c.id) c.id = uid('c_');
      if (!Array.isArray(c.templates)) c.templates = [];
      c.templates = c.templates.map(normTemplate);
    }
    if (!this.cache.sync) this.cache.sync = { folder: '' };
    // migrate legacy bookmarks that pointed at an ephemeral SFTP session id
    let migrated = false;
    for (const b of this.cache.bookmarks) {
      const uri = String(b.uri || '');
      if (uri.startsWith('sftp://')) {
        const rest = uri.slice('sftp://'.length);
        const slash = rest.indexOf('/');
        const p = slash === -1 ? '/' : rest.slice(slash);
        b.kind = 'sftp';
        b.path = p || '/';
        b.uri = '';
        if (!b.connId && this.cache.connections.length === 1) b.connId = this.cache.connections[0].id;
        migrated = true;
      }
    }
    if (migrated && this.configPath) {
      try { this.save(); } catch (_) {}
    }
    this.cache.sync.folder = this.dataDir !== this.userData ? this.dataDir : this.cache.sync.folder || '';
    return this.cache;
  }

  get() {
    if (!this.cache) this.load();
    return this.cache;
  }

  secretsPath() {
    // всегда вне синхронизируемой папки config.json
    const dir = path.join(os.homedir(), '.rootpane');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
    return path.join(dir, 'secrets.json');
  }

  save() {
    if (!this.cache) return;
    this.lastSelfWrite = Date.now();
    // API-ключ Syncthing не должен уезжать в общий config.json
    try {
      const key = this.cache?.syncthing?.apiKey || '';
      const keyPaths = {};
      for (const c of (this.cache.connections || [])) if (c && c.id) keyPaths[c.id] = c.keyPath || '';
      fs.writeFileSync(this.secretsPath(), JSON.stringify({ syncthingApiKey: key, keyPaths }, null, 2), 'utf8');
    } catch (_) {}
    const clean = JSON.parse(JSON.stringify(this.cache));
    if (clean.syncthing) clean.syncthing.apiKey = '';
    for (const c of (clean.connections || [])) if (c) c.keyPath = '';
    const tmp = this.configPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
    fs.renameSync(tmp, this.configPath);
  }

  patch(patch) {
    const cur = this.get();
    const next = deepMerge(cur, patch || {});
    // hotkeys are a map of action -> spec: replace instead of merging, otherwise
    // "reset" and single-key removal keep resurrecting old bindings
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'keys')) {
      next.keys = { ...(patch.keys || {}) };
    }
    this.cache = next;
    this.save();
    return this.cache;
  }

  addConnection(conn) {
    const src = conn || {};
    const id = src.id || uid('c_');
    // merge with the stored profile so fields added later (sudo password, group, ...) survive a save
    const prev = this.get().connections.find((x) => x.id === id) || {};
    const c = {
      ...prev,
      ...src,
      id,
      name: src.name !== undefined ? src.name : (prev.name || ''),
      host: src.host !== undefined ? src.host : (prev.host || ''),
      port: Number(src.port) || prev.port || 22,
      user: src.user !== undefined ? src.user : (prev.user || ''),
      auth: src.auth || prev.auth || 'key',
      keyPath: src.keyPath !== undefined ? src.keyPath : (prev.keyPath || ''),
      passphrase: src.passphrase !== undefined ? src.passphrase : (prev.passphrase || ''),
      password: src.password !== undefined ? src.password : (prev.password || ''),
      agent: src.agent !== undefined ? !!src.agent : !!prev.agent,
      configAlias: src.configAlias !== undefined ? src.configAlias : (prev.configAlias || ''),
      useConfigHost: src.useConfigHost !== undefined ? !!src.useConfigHost : !!prev.useConfigHost,
      color: src.color || prev.color || '#5b9dff',
      templates: (src.templates || prev.templates || []).map(normTemplate),
      defaultPath: src.defaultPath !== undefined ? src.defaultPath : (prev.defaultPath || ''),
      proxyJump: src.proxyJump !== undefined ? src.proxyJump : (prev.proxyJump || ''),
      sudoPassword: src.sudoPassword !== undefined ? src.sudoPassword : (prev.sudoPassword || ''),
      groupId: src.groupId !== undefined ? src.groupId : (prev.groupId || '')
    };
    // сохраняем позицию профиля: иначе сохранение настроек сбрасывает порядок внутри групп
    const list = this.get().connections.slice();
    const at = list.findIndex((x) => x.id === c.id);
    if (at >= 0) list[at] = c; else list.push(c);
    this.cache.connections = list;
    this.save();
    return c;
  }

  removeConnection(id) {
    this.cache.connections = this.get().connections.filter((x) => x.id !== id);
    this.save();
  }

  /* -------- templates -------- */
  saveTemplate(t, scope) {
    const item = normTemplate(t);
    if (scope === 'local' || (scope && scope.local)) {
      this.cache.localTemplates = (this.get().localTemplates || []).filter((x) => x.id !== item.id).concat([item]);
      this.save();
      return item;
    }
    if (scope && scope.connectionId) {
      const conn = this.get().connections.find((c) => c.id === scope.connectionId);
      if (conn) conn.templates = conn.templates.filter((x) => x.id !== item.id).concat([item]);
      this.save();
      return item;
    }
    this.cache.templates = this.get().templates.filter((x) => x.id !== item.id).concat([item]);
    this.save();
    return item;
  }

  removeTemplate(id, scope) {
    if (scope === 'local' || (scope && scope.local)) {
      this.cache.localTemplates = (this.get().localTemplates || []).filter((x) => x.id !== id);
      this.save();
      return true;
    }
    if (scope && scope.connectionId) {
      const conn = this.get().connections.find((c) => c.id === scope.connectionId);
      if (conn) conn.templates = conn.templates.filter((x) => x.id !== id);
    } else {
      this.cache.templates = this.get().templates.filter((x) => x.id !== id);
    }
    this.save();
    return true;
  }

  addBookmark(bm) {
    const b = {
      id: bm.id || 'b_' + Date.now().toString(36),
      name: bm.name || '',
      kind: bm.kind || 'local',
      uri: bm.uri || '',
      connId: bm.connId || '',
      path: bm.path || '',
      groupId: bm.groupId || '',
      color: bm.color || '',
      emoji: bm.emoji || '',
      panes: Array.isArray(bm.panes) ? bm.panes : null,
      createdAt: Date.now()
    };
    const key = b.kind === 'group' ? 'group:' + b.id : b.uri;
    this.cache.bookmarks = this.get().bookmarks.filter((x) => x.id !== b.id && (b.kind === 'group' || x.uri !== key));
    this.cache.bookmarks.push(b);
    this.save();
    return b;
  }

  updateBookmark(id, patch) {
    const b = this.get().bookmarks.find((x) => x.id === id);
    if (!b) throw new Error('Закладка не найдена');
    Object.assign(b, patch);
    this.save();
    return b;
  }

  removeBookmark(id) {
    this.cache.bookmarks = this.get().bookmarks.filter((x) => x.id !== id);
    this.save();
  }

  /* Portable export: config + keys in one JSON file */
  async exportBundle(filePath) {
    const bundle = {
      app: 'RootPane',
      bundleVersion: 2,
      exportedAt: new Date().toISOString(),
      config: this.get(),
      keys: {}
    };
    const kd = this.keysDir();
    for (const f of await fsp.readdir(kd)) {
      const full = path.join(kd, f);
      const st = await fsp.stat(full);
      if (st.isFile() && st.size < 512 * 1024) bundle.keys[f] = (await fsp.readFile(full)).toString('base64');
    }
    await fsp.writeFile(filePath, JSON.stringify(bundle, null, 2), 'utf8');
    return { path: filePath, keys: Object.keys(bundle.keys).length };
  }

  async importBundle(filePath, mode = 'merge') {
    const raw = JSON.parse(await fsp.readFile(filePath, 'utf8'));
    if (!raw || !raw.config) throw new Error('Файл не является резервной копией RootPane');
    const kd = this.keysDir();
    for (const [name, b64] of Object.entries(raw.keys || {})) {
      const target = path.join(kd, path.basename(name));
      if (!fs.existsSync(target) || mode === 'replace') await fsp.writeFile(target, Buffer.from(b64, 'base64'));
    }
    if (mode === 'replace') {
      this.cache = deepMerge(DEFAULTS, raw.config);
    } else {
      const cur = this.get();
      const byId = new Map(cur.connections.map((c) => [c.id, c]));
      for (const c of raw.config.connections || []) byId.set(c.id, c);
      const bm = new Map(cur.bookmarks.map((b) => [b.id, b]));
      for (const b of raw.config.bookmarks || []) bm.set(b.id, b);
      const tpl = new Map(cur.templates.map((t) => [t.id, t]));
      for (const t of raw.config.templates || []) tpl.set(t.id, t);
      this.cache = deepMerge(cur, raw.config);
      this.cache.connections = [...byId.values()];
      this.cache.bookmarks = [...bm.values()];
      this.cache.templates = [...tpl.values()];
    }
    this.cache.templates = this.cache.templates.map(normTemplate);
    this.save();
    return this.get();
  }
}

module.exports = new Store();
module.exports.DEFAULTS = DEFAULTS;
