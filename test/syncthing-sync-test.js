'use strict';
// Сценарий двух машин с общей папкой Syncthing (без самого Syncthing: общий каталог).
const fs = require('fs');
const path = require('path');
const os = require('os');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-sync-'));
const A = path.join(root, 'machineA');
const B = path.join(root, 'machineB');
const S = path.join(root, 'shared');
for (const d of [A, B, S]) fs.mkdirSync(d, { recursive: true });

const store = require('../electron/store');

(async () => {
  const out = {};

  // --- машина A: свои настройки, затем выбираем общую папку
  store.init(A);
  store.patch({ connections: [{ id: 'cA', name: 'From-A', host: '10.0.0.1', user: 'u', port: 22 }] });
  fs.writeFileSync(path.join(store.keysDir(), 'id_a'), 'KEY-A');
  const r1 = await store.adoptDataDir(S);
  out.firstSwitch = { imported: r1.imported, connections: store.get().connections.map((c) => c.name) };
  out.sharedConfigExists = fs.existsSync(path.join(S, 'config.json'));
  out.keysCopiedToShared = fs.existsSync(path.join(S, 'keys', 'id_a'));

  // --- машина B: другие настройки, подключаем ту же общую папку
  store.init(B);
  store.patch({ connections: [{ id: 'cB', name: 'From-B', host: '10.0.0.2', user: 'u', port: 22 }] });
  const r2 = await store.adoptDataDir(S);
  out.secondSwitch = { imported: r2.imported, connections: store.get().connections.map((c) => c.name) };
  out.sharedStillA = JSON.parse(fs.readFileSync(path.join(S, 'config.json'), 'utf8')).connections.map((c) => c.name);
  out.backupFiles = fs.readdirSync(S).filter((f) => f.startsWith('config.backup-')).length;
  out.keysMergedIntoB = fs.existsSync(path.join(store.keysDir(), 'id_a'));

  // --- живое обновление: «Syncthing» дописал профиль в общий config.json
  await new Promise((res) => setTimeout(res, 1500));
  let externalFired = 0;
  store.onExternal = (cfg) => { externalFired++; };
  const cfg = JSON.parse(fs.readFileSync(path.join(S, 'config.json'), 'utf8'));
  cfg.connections.push({ id: 'cC', name: 'From-Syncthing', host: '10.0.0.3', user: 'u', port: 22 });
  fs.writeFileSync(path.join(S, 'config.json'), JSON.stringify(cfg, null, 2));
  await new Promise((res) => setTimeout(res, 1600));
  out.externalEvents = externalFired;
  out.connectionsAfterExternal = store.get().connections.map((c) => c.name);

  store.watchConfig && store.watcher && store.watcher.close();
  fs.rmSync(root, { recursive: true, force: true });
  console.log(JSON.stringify(out, null, 2));
  const ok = out.firstSwitch.imported === false
    && out.sharedConfigExists
    && out.keysCopiedToShared
    && out.secondSwitch.imported === true
    && out.secondSwitch.connections.includes('From-A')
    && out.sharedStillA.includes('From-A')
    && out.backupFiles >= 1
    && out.keysMergedIntoB
    && out.externalEvents >= 1
    && out.connectionsAfterExternal.includes('From-Syncthing');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
