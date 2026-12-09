(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    const paneTabs = (i) => [...document.querySelectorAll('.pane')][i].querySelectorAll('.tab').length;
    const activeTabIdx = (i) => {
      const tabs = [...[...document.querySelectorAll('.pane')][i].querySelectorAll('.tab')];
      return tabs.findIndex((t) => t.classList.contains('active'));
    };
    // focus left pane and open two more tabs
    const leftList = document.querySelectorAll('.pane')[0].querySelector('.list-body');
    leftList.focus();
    press(leftList, 't', 'KeyT', 84, { ctrlKey: true });
    await wait(900);
    press(document.activeElement, 't', 'KeyT', 84, { ctrlKey: true });
    await wait(900);
    out.tabsLeft = paneTabs(0);
    out.active0 = activeTabIdx(0);

    press(document.activeElement, '2', 'Digit2', 50, { ctrlKey: true });
    await wait(500);
    out.afterCtrl2 = activeTabIdx(0);
    press(document.activeElement, '3', 'Digit3', 51, { ctrlKey: true });
    await wait(500);
    out.afterCtrl3 = activeTabIdx(0);
    press(document.activeElement, '1', 'Digit1', 49, { ctrlKey: true });
    await wait(500);
    out.afterCtrl1 = activeTabIdx(0);

    // terminal sessions
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(4000);
    const ta = document.querySelector('.dock .xterm-helper-textarea');
    ta.focus();
    press(ta, '1', 'Digit1', 49, { ctrlKey: true });
    await wait(500);
    const dockTabs = () => [...document.querySelectorAll('.dock-tab')];
    out.dockCount = dockTabs().length;
    out.dockActive1 = dockTabs().findIndex((t) => t.classList.contains('active'));
    out.dockLabels = dockTabs().map((t) => t.textContent.trim());

    // Ctrl+1 inside terminal must not type a character into the shell
    const before = document.querySelector('.dock .xterm-rows')?.textContent || '';
    press(ta, '1', 'Digit1', 49, { ctrlKey: true });
    await wait(400);
    const after = document.querySelector('.dock .xterm-rows')?.textContent || '';
    out.noTyping = after.length === before.length || !/[0-9]/.test(after.slice(-3));
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
