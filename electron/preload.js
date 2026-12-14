'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args).then((r) => {
  if (r && r.ok === false) {
    const err = new Error(r.error || 'Ошибка');
    err.kind = r.kind;
    err.code = r.code;
    throw err;
  }
  return r ? r.data : null;
});

const on = (channel, cb) => {
  const listener = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('api', {
  app: {
    info: () => call('app:info'),
    minimize: () => ipcRenderer.send('win:minimize'),
    maximize: () => ipcRenderer.send('win:maximize'),
    close: () => ipcRenderer.send('win:close'),
    isMaximized: () => call('win:isMaximized'),
    copy: (t) => call('app:copy', t),
    paste: () => call('app:paste'),
    occtWasm: () => call('occt:wasm'),
    openLogs: () => call('app:openLogs'),
    installedApps: () => call('app:installedApps'),
    pickApp: () => call('app:pickApp'),
    openExternal: (url) => call('shell:openExternal', url)
  },
  onExternalChanged: (cb) => {
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on('external:changed', h);
    return () => ipcRenderer.removeListener('external:changed', h);
  },
  onSettingsExternal: (cb) => {
    const h = () => cb();
    ipcRenderer.on('settings:external', h);
    return () => ipcRenderer.removeListener('settings:external', h);
  },
  settings: {
    get: () => call('settings:get'),
    patch: (p) => call('settings:patch', p),
    setDataDir: () => call('settings:setDataDir'),
    exportBundle: () => call('settings:export'),
    exportTo: (p) => call('settings:exportTo', p),
    importBundle: () => call('settings:import'),
    importFrom: (p, mode) => call('settings:importFrom', p, mode)
  },
  dialog: {
    openFolder: (o) => call('dialog:openFolder', o),
    openFile: (o) => call('dialog:openFile', o),
    saveFile: (o) => call('dialog:saveFile', o),
    message: (o) => call('dialog:message', o)
  },
  conn: {
    list: () => call('conn:list'),
    save: (c) => call('conn:save', c),
    remove: (id) => call('conn:delete', id),
    test: (c) => call('conn:test', c)
  },
  bookmark: {
    add: (b) => call('bookmark:add', b),
    update: (id, p) => call('bookmark:update', id, p),
    remove: (id) => call('bookmark:remove', id)
  },
  template: {
    save: (t, scope) => call('template:save', t, scope),
    remove: (id, scope) => call('template:delete', id, scope)
  },
  fs: {
    list: async (uri, opts) => JSON.parse(await call('fs:list', uri, opts)),
    drives: () => call('fs:drives'),
    stat: (uri) => call('fs:stat', uri),
    mkdir: (uri, name) => call('fs:mkdir', uri, name),
    rename: (uri, name) => call('fs:rename', uri, name),
    remove: (uris, opts) => call('fs:delete', uris, opts),
    readText: (uri, max, enc) => call('fs:readText', uri, max, enc),
    readBinary: (uri) => call('fs:readBinary', uri),
    readChunk: (uri, offset, length) => call('fs:readChunk', uri, offset, length),
    detect: (uri) => call('fs:detect', uri),
    tempLocal: (uri) => call('fs:tempLocal', uri),
    previewImage: (uri) => call('fs:previewImage', uri),
    writeText: (uri, text, enc) => call('fs:writeText', uri, text, enc),
    writeChunk: (o) => call('fs:writeChunk', o),
    readChunkText: (uri, off, len, enc, align) => call('fs:readChunkText', uri, off, len, enc, align),
    open: (uri) => call('fs:open', uri),
    openWith: (uri, command) => call('fs:openWith', { uri, command }),
    externalApply: (uri, temp) => call('fs:externalApply', { uri, temp }),
    reveal: (uri) => call('fs:reveal', uri),
    search: (uri, q, opts) => call('fs:search', uri, q, opts),
    space: (uri) => call('fs:space', uri),
    parent: (uri) => call('fs:parent', uri),
    join: (uri, name) => call('fs:join', uri, name),
    display: (uri) => call('fs:display', uri),
    home: () => call('fs:home'),
    transfer: (p) => call('fs:transfer', p),
    cancel: (opId) => call('fs:cancel', opId)
  },
  arc: {
    create: (p) => call('arc:create', p),
    extract: (p) => call('arc:extract', p),
    test: (uri) => call('arc:test', uri),
    info: (uri) => call('arc:info', uri)
  },
  ssh: {
    config: () => call('ssh:config'),
    keys: () => call('ssh:keys'),
    readPub: (p) => call('ssh:readPub', p),
    generateKey: (o) => call('ssh:generateKey', o),
    importKey: () => call('ssh:importKey'),
    installKey: (o) => call('ssh:installKey', o),
    sftpConnect: (c) => call('ssh:sftpConnect', c),
    sftpClose: (id) => call('ssh:sftpClose', id),
    exec: (o) => call('ssh:exec', o),
    execOnce: (o) => call('ssh:execOnce', o),
    shellOpen: (c) => call('ssh:shellOpen', c),
    shellWrite: (id, d) => call('ssh:shellWrite', id, d),
    shellWriteFast: (id, d) => { ipcRenderer.send('ssh:shellWriteFast', id, d); return Promise.resolve(true); },
    shellResize: (id, c, r) => call('ssh:shellResize', id, c, r),
    shellClose: (id) => call('ssh:shellClose', id),
    isAlive: (id) => call('ssh:shellData', id),
    sudoSet: (o) => call('ssh:sudoSet', o),
    sudoState: (id) => call('ssh:sudoState', id),
    sudoDrop: (id) => call('ssh:sudoDrop', id),
    sudoExec: (o) => call('ssh:sudoExec', o),
    sudoWrite: (o) => call('ssh:sudoWrite', o),
    sudoRemove: (o) => call('ssh:sudoRemove', o),
    sudoMkdir: (o) => call('ssh:sudoMkdir', o),
    sudoRename: (o) => call('ssh:sudoRename', o),
    sudoRead: (o) => call('ssh:sudoRead', o),
    complete: (o) => call('ssh:complete', o),
    home: (id) => call('ssh:home', id),
    chmod: (o) => call('ssh:chmod', o),
    chown: (o) => call('ssh:chown', o)
  },
  updater: {
    version: () => call('updater:version'),
    check: (o) => call('updater:check', o),
    install: (info) => call('updater:install', info)
  },
  doc: {
    preview: (uri) => call('doc:preview', uri)
  },
  format: {
    php: (text) => call('format:php', text)
  },
  local: {
    start: (o) => call('local:start', o),
    write: (id, d) => call('local:write', id, d),
    writeFast: (id, d) => { ipcRenderer.send('local:writeFast', id, d); return Promise.resolve(true); },
    interrupt: (id) => call('local:interrupt', id),
    run: (o) => call('local:run', o),
    complete: (o) => call('local:complete', o),
    close: (id) => call('local:close', id)
  },
  syncthing: {
    status: () => call('syncthing:status'),
    test: (cfg) => call('syncthing:test', cfg)
  },
  net: {
    list: () => call('net:list'),
    map: (o) => call('net:map', o),
    reconnect: (o) => call('net:reconnect', o),
    unmap: (l) => call('net:unmap', l)
  },
  events: {
    opProgress: (cb) => on('op:progress', cb),
    termData: (cb) => on('term:data', cb),
    termClosed: (cb) => on('term:closed', cb),
    sftpClosed: (cb) => on('sftp:closed', cb),
    localData: (cb) => on('local:data', cb),
    localClosed: (cb) => on('local:closed', cb),
    winState: (cb) => on('win:state', cb),
    updaterEvent: (cb) => on('updater:event', cb)
  }
});
