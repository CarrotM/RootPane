(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const key = (el, k, code, kc, extra = {}) => (el || document.activeElement || window).dispatchEvent(
      new KeyboardEvent('keydown', { key: k, code, keyCode: kc, which: kc, bubbles: true, cancelable: true, ...extra }));
    const out = {};
    const connect = async (paneIdx) => {
      const panes = document.querySelectorAll('.pane');
      md(panes[paneIdx].querySelector('.list-body'));
      await wait(300);
      const side = [...document.querySelectorAll('.side-item')].find((i) => /inst-check|testlocal|profile-saved|sftp/i.test(i.textContent));
      if (!side) throw new Error('no connection in sidebar');
      side.click();
      await wait(4500);
    };
    await connect(0);
    out.leftTab = document.querySelectorAll('.pane')[0].querySelector('.tab.active .tab-label')?.textContent;
    out.leftKind = document.querySelectorAll('.pane')[0].querySelector('.tab.active .tab-label')?.textContent;
    await connect(1);
    out.rightTab = document.querySelectorAll('.pane')[1].querySelector('.tab.active .tab-label')?.textContent;

    // focus LEFT pane, select first real file, press F5
    const leftList = document.querySelectorAll('.pane')[0].querySelector('.list-body');
    md(leftList); leftList.focus(); await wait(300);
    const fileRow = [...document.querySelectorAll('.pane')[0].querySelectorAll('.file-row')]
      .find((r) => !r.textContent.includes('..') && /\w+\.\w+/.test(r.querySelector('.nm')?.textContent || ''));
    if (!fileRow) throw new Error('no file in left pane');
    const fileName = fileRow.querySelector('.nm').textContent;
    md(fileRow); await wait(300);
    key(leftList, 'F5', 'F5', 116);
    await wait(700);
    const dest = document.querySelector('.modal input.input.mono')?.value || null;
    out.dialogDest = dest;
    out.fileName = fileName;
    // confirm copy
    const ok = [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Копировать');
    ok?.click();
    await wait(4000);
    const rightNames = [...document.querySelectorAll('.pane')[1].querySelectorAll('.nm')].map((n) => n.textContent);
    out.copiedVisibleRight = rightNames.includes(fileName);
    out.err = document.querySelector('.toast')?.textContent || null;

    // focus RIGHT pane -> F5 destination must be the LEFT tab
    const rightList = document.querySelectorAll('.pane')[1].querySelector('.list-body');
    md(rightList); rightList.focus(); await wait(300);
    key(rightList, 'F5', 'F5', 116);
    await wait(700);
    out.destWhenRightFocused = document.querySelector('.modal input.input.mono')?.value || null;
    const cancel = [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Отмена');
    cancel?.click();
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
