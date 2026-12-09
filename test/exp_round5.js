(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    // theme button gone
    out.themeBtn = !!document.querySelector('[title="Сменить тему"]');
    // group collapse isolation
    const heads = [...document.querySelectorAll('.side-group-head')];
    out.groupNames = heads.map((h) => h.textContent.trim());
    const groupCount = 3;
    const bmGroup = heads.find((h) => h.textContent.includes('Буки-группа'));
    const sshGroup = heads.slice(-groupCount).find((h) => h.textContent.includes('SSH-группа'));
    const bmItemVisible = () => !!document.querySelector('.side-item .lbl') && [...document.querySelectorAll('.side-item .lbl')].some((l) => l.textContent === 'Закладка в группе');
    out.bmBefore = bmItemVisible();
    sshGroup.click(); await wait(700);
    out.bmAfterSshCollapse = bmItemVisible();
    out.sshItemsAfterCollapse = [...document.querySelectorAll('.side-group.collapsed')].length;
    bmGroup.click(); await wait(700);
    out.bmCollapsedNow = !bmItemVisible();
    out.state = await window.api.settings.get().then((s) => ({ conn: s.ui.collapsedConnGroups, bm: s.ui.collapsedBookmarkGroups }));
    // restore
    sshGroup.click(); await wait(300); if (bmItemVisible()) {} else bmGroup.click();
    await wait(500);
    // space bar local
    out.spaceLocal = !!document.querySelector('.pane .spacebar');
    out.spaceText = document.querySelector('.pane .space-wrap')?.textContent || null;
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
