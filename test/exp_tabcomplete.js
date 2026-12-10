(async () => {
  try {
    const r = await window.api.local.start({ cwd: 'C:/Users/Admin' });
    const a = await window.api.local.complete({ cwd: 'C:/Users/Admin', prefix: 'Dow' });
    const b = await window.api.local.complete({ cwd: 'C:/Users/Admin', prefix: '' });
    const c = await window.api.local.complete({ cwd: '', prefix: 'Doc' });
    await window.api.local.close(r.id);
    return JSON.stringify({ dow: a.map((x) => x.path).slice(0, 4), emptyCount: b.length, emptyFirst: b.slice(0, 3).map((x) => x.path), noCwd: c.map((x) => x.path).slice(0, 3) });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
