(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = [...document.querySelectorAll('.side-group')].find((x) => x.querySelector('.side-group-head')?.textContent.includes('Магазины'));
    if (!g) return 'no group';
    g.querySelector('.grp-del').click();
    await wait(1200);
    const cfg = await window.api.settings.get();
    return JSON.stringify({
      groups: cfg.connectionGroups.map((x) => x.name),
      connGroup: cfg.connections[0].groupId,
      sidebarGroupHeads: [...document.querySelectorAll('.side-group-head')].map((h) => h.textContent.replace(/\s+/g, ' ').trim())
    });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
