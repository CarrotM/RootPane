'use strict';
const http = require('http');
const https = require('https');
const { URL } = require('url');

function request(baseUrl, apiKey, endpoint, timeout = 6000) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(endpoint, baseUrl); } catch (e) { return reject(new Error('Некорректный URL Syncthing')); }
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method: 'GET',
        headers: { 'X-API-Key': apiKey || '', Accept: 'application/json' },
        timeout,
        rejectUnauthorized: false
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          if (res.statusCode === 403 || res.statusCode === 401) return reject(new Error('Неверный API-ключ Syncthing'));
          if (res.statusCode >= 400) return reject(new Error(`Syncthing HTTP ${res.statusCode} на ${endpoint}`));
          try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({ raw: data }); }
        });
      }
    );
    req.on('timeout', () => { req.destroy(new Error('Syncthing не отвечает (таймаут)')); });
    req.on('error', (e) => reject(new Error(e.code === 'ECONNREFUSED' ? 'Syncthing не запущен по адресу ' + baseUrl : e.message)));
    req.end();
  });
}

function shortId(id) {
  return String(id || '').replace(/[^A-Z0-9]/gi, '').slice(0, 7).toUpperCase();
}

async function status(cfg) {
  const url = (cfg && cfg.url) || 'http://127.0.0.1:8384';
  const key = (cfg && cfg.apiKey) || '';
  const [sys, conns, devices, folders] = await Promise.all([
    request(url, key, '/rest/system/status'),
    request(url, key, '/rest/system/connections').catch(() => ({ connections: {} })),
    request(url, key, '/rest/config/devices').catch(() => []),
    request(url, key, '/rest/config/folders').catch(() => [])
  ]);
  const devIds = new Set(Object.keys(conns.connections || {}));
  const devList = (Array.isArray(devices) ? devices : []).map((d) => {
    const c = (conns.connections || {})[d.deviceID] || {};
    return {
      id: d.deviceID,
      short: shortId(d.deviceID),
      name: d.name || shortId(d.deviceID),
      connected: devIds.has(d.deviceID) ? !!c.connected : false,
      address: c.address || '',
      inBytes: c.inBytesTotal || 0,
      outBytes: c.outBytesTotal || 0,
      paused: !!d.paused
    };
  }).filter((d) => d.id !== sys.myID);

  const folderList = [];
  for (const f of Array.isArray(folders) ? folders : []) {
    let comp = null;
    try { comp = await request(url, key, `/rest/db/completion?folder=${encodeURIComponent(f.id)}&device=${encodeURIComponent(sys.myID)}`); } catch (_) {}
    folderList.push({
      id: f.id,
      label: f.label || f.id,
      path: f.path,
      paused: !!f.paused,
      completion: comp && typeof comp.completion === 'number' ? comp.completion : null,
      needBytes: (comp && comp.needBytes) || 0,
      needItems: (comp && comp.needItems) || 0,
      state: comp && comp.state ? comp.state : ''
    });
  }

  let pendingDevices = 0;
  let pendingFolders = 0;
  try {
    const p = await request(url, key, '/rest/cluster/pending/devices');
    pendingDevices = Object.keys(p || {}).length;
  } catch (_) {}
  try {
    const p = await request(url, key, '/rest/cluster/pending/folders');
    pendingFolders = Object.keys(p || {}).length;
  } catch (_) {}

  return {
    ok: true,
    url,
    myID: sys.myID || '',
    short: shortId(sys.myID),
    uptime: sys.uptime || 0,
    version: sys.version || '',
    devices: devList,
    folders: folderList,
    pending: { devices: pendingDevices, folders: pendingFolders },
    totals: { inBytes: (conns.total && conns.total.inBytesTotal) || 0, outBytes: (conns.total && conns.total.outBytesTotal) || 0 },
    updatedAt: Date.now()
  };
}

module.exports = { status, request };
