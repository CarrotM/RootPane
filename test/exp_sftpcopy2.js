(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const key = (el, k, code, kc, extra = {}) => (el || document.activeElement || window).dispatchEvent(
      new KeyboardEvent('keydown', { key: k, code, keyCode: kc, which: kc, bubbles: true, cancelable: true, ...extra }));
    const out = {};
    const connect = async (pane, name) => {
      md(document.querySelectorAll('.pane')[pane].querySelector('.list-body'));
      await wait(350);
      const item = [...document.querySelectorAll('.side-item')].find((s) => s.textContent.trim() === name);
      if (!item) throw new Error('sidebar item not found: ' + name);
      item.click();
      await wait(5500);
    };
    md(document.querySelectorAll('.pane')[0].querySelector('.list-body'));
    await wait(200);
    await connect(1, 'inst-check-2');
    await wait(500);
    await connect(0, 'inst-check');
    await wait(500);
    const uriOf = (i) => document.querySelectorAll('.pane')[i].querySelector('.tab.active')?.title;
    out.uris = [uriOf(0), uriOf(1)];
    out.labels = [0,1].map((i) => document.querySelectorAll('.pane')[i].querySelector('.tab.active .tab-label')?.textContent);
    out.activePane = [...document.querySelectorAll('.pane')].map((p) => p.className);

    const leftList = document.querySelectorAll('.pane')[0].querySelector('.list-body');
    md(leftList); leftList.focus(); await wait(300);
    const row = [...document.querySelectorAll('.pane')[0].querySelectorAll('.file-row')].find((r) => (r.querySelector('.nm')?.textContent || '') === 'readme.txt');
    if (!row) throw new Error('readme.txt not in left pane: ' + [...document.querySelectorAll('.pane')[0].querySelectorAll('.nm')].map((n) => n.textContent).join(','));
    md(row); await wait(300);
    key(leftList, 'F5', 'F5', 116);
    await wait(800);
    out.dialogDest = document.querySelector('.modal input.input.mono')?.value || null;
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Копировать')?.click();
    await wait(6000);
    out.rightUriAfter = document.querySelectorAll('.pane')[1].querySelector('.tab.active')?.title;
    out.rightNames = [...document.querySelectorAll('.pane')[1].querySelectorAll('.nm')].map((n) => n.textContent);
    out.copied = out.rightNames.includes('readme.txt');
    out.toast = document.querySelector('.toast')?.textContent || null;

    // right pane focused -> destination must be the left tab
    const rightList = document.querySelectorAll('.pane')[1].querySelector('.list-body');
    md(rightList); rightList.focus(); await wait(300);
    const rrow = [...document.querySelectorAll('.pane')[1].querySelectorAll('.file-row')].find((r) => (r.querySelector('.nm')?.textContent || '') === 'readme.txt');
    if (rrow) { md(rrow); await wait(250); }
    key(rightList, 'F5', 'F5', 116);
    await wait(800);
    out.destWhenRightFocused = document.querySelector('.modal input.input.mono')?.value || null;
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Отмена')?.click();
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
