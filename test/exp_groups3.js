(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const cfg0 = await window.api.settings.get();
    out.groupsBefore = cfg0.connectionGroups;
    out.connGroupBefore = cfg0.connections[0] && cfg0.connections[0].groupId;

    // 1) create a second group
    const addGroupBtn = [...document.querySelectorAll('.side-title .icon-btn')].find((b) => b.getAttribute('title') === 'Новая группа');
    addGroupBtn.click();
    await wait(500);
    const inp = document.querySelector('.modal input.input');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, 'Склады');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(200);
    [...document.querySelectorAll('.modal button')].find((b) => /Создать/.test(b.textContent)).click();
    await wait(900);
    let cfg = await window.api.settings.get();
    out.groupsAfterCreate = cfg.connectionGroups.map((g) => g.name);

    // 2) collapse the first group and keep it collapsed
    const heads = [...document.querySelectorAll('.side-group-head')];
    heads[0].click();
    await wait(700);
    cfg = await window.api.settings.get();
    out.collapsedStored = cfg.ui.collapsedGroups;

    // 3) drag the second group above the first
    const heads2 = [...document.querySelectorAll('.side-group')].filter((g) => g.querySelector('.side-group-head'));
    const from = heads2[heads2.length - 1];
    const to = heads2[0];
    const dt = new DataTransfer();
    from.querySelector('.side-group-head').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await wait(800);
    cfg = await window.api.settings.get();
    out.orderAfterDrag = cfg.connectionGroups.map((g) => g.name);

    // 4) delete the first group in the new order (Магазины) -> items fall back to ungrouped
    const targetName = out.orderAfterDrag[0];
    const targetGroup = [...document.querySelectorAll('.side-group')].find((g) => g.querySelector('.side-group-head')?.textContent.includes(targetName));
    targetGroup.querySelector('.grp-del').click();
    await wait(1000);
    cfg = await window.api.settings.get();
    out.groupsAfterDelete = cfg.connectionGroups.map((g) => g.name);
    out.connGroupAfter = cfg.connections[0] && cfg.connections[0].groupId;
    out.bookmarksWithGroup = cfg.bookmarks.filter((b) => b.groupId).length;
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
