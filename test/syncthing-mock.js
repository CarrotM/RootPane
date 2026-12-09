'use strict';
const http = require('http');

const state = {
  myID: 'ROOTPANE-TEST-DEVICE-ID-ABCDEF',
  version: 'v1.27.9',
  devices: [{ deviceID: 'DEV-WORKSTATION', name: 'workstation-linux' }, { deviceID: 'DEV-LAPTOP', name: 'laptop-fedora' }],
  folders: [{ id: 'projects', label: 'Проекты', path: '/srv/projects' }, { id: 'photos', label: 'Фото', path: '/srv/photos' }]
};

http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    res.setHeader('Content-Type', 'application/json');
    if (u.pathname === '/rest/system/status') return res.end(JSON.stringify({ myID: state.myID, uptime: 86400, version: state.version }));
    if (u.pathname === '/rest/system/connections')
      return res.end(JSON.stringify({
        connections: {
          'DEV-WORKSTATION': { connected: true, address: '192.168.1.10:22000', inBytesTotal: 1048576, outBytesTotal: 524288 },
          'DEV-LAPTOP': { connected: false, address: '', inBytesTotal: 0, outBytesTotal: 0 }
        },
        total: { inBytesTotal: 1048576, outBytesTotal: 524288 }
      }));
    if (u.pathname === '/rest/config/devices') return res.end(JSON.stringify(state.devices.map((d) => ({ ...d }))));
    if (u.pathname === '/rest/config/folders') return res.end(JSON.stringify(state.folders.map((f) => ({ ...f }))));
    if (u.pathname === '/rest/db/completion') {
      const f = u.searchParams.get('folder');
      return res.end(JSON.stringify(f === 'photos'
        ? { completion: 42.7, needBytes: 73400320, needItems: 217, state: 'syncing' }
        : { completion: 100, needBytes: 0, needItems: 0, state: 'idle' }));
    }
    if (u.pathname === '/rest/cluster/pending/devices') return res.end(JSON.stringify({ 'DEV-NEW': { time: '2026-12-08T10:00:00Z' } }));
    if (u.pathname === '/rest/cluster/pending/folders') return res.end('{}');
    res.statusCode = 404;
    res.end('{}');
  })
  .listen(8399, '127.0.0.1', () => console.log('SYNCTHING MOCK on 8384'));
