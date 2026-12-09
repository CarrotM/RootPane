(async () => {
  try {
    const cfg = await window.api.settings.get();
    const conn = cfg.connections[0];
    const before = { id: conn.id, name: conn.name, host: conn.host, sudoPassword: conn.sudoPassword };
    const saved = await window.api.conn.save({ ...conn, name: 'saved-via-ipc', sudoPassword: 'p1', groupId: '' });
    const after = await window.api.settings.get();
    const got = after.connections.find((c) => c.id === conn.id);
    return JSON.stringify({ before, saved: { name: saved.name, sudoPassword: saved.sudoPassword }, stored: { name: got.name, sudoPassword: got.sudoPassword } });
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
