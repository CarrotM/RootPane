(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(4200);
    const list = document.querySelector('.pane:not(.inactive) .list-body') || document.querySelector('.pane .list-body');
    list.focus();
    out.focusBefore = document.activeElement.className;

    press(document.activeElement, 'Tab', 'Tab', 9, { shiftKey: true });
    await wait(700);
    out.afterFirst = { cls: document.activeElement.className, inDock: !!(document.activeElement.closest && document.activeElement.closest('.dock, .xterm')) };

    press(document.activeElement, 'Tab', 'Tab', 9, { shiftKey: true });
    await wait(700);
    out.afterSecond = { cls: document.activeElement.className, isList: (document.activeElement.className || '').includes('list-body') };

    // Tab still switches panes in the file manager
    const paneIdx = () => [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'));
    const before = paneIdx();
    press(document.activeElement, 'Tab', 'Tab', 9);
    await wait(400);
    out.tabPaneSwitch = { before, after: paneIdx() };

    // terminal: Tab completes, focus stays
    const ta = document.querySelector('.dock .xterm-helper-textarea');
    ta.focus();
    const type = async (s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(15); } };
    await type('cd ../.demo'); press(ta, 'Enter', 'Enter', 13); await wait(1500);
    await type('ls cust'); await wait(200);
    const ev = press(ta, 'Tab', 'Tab', 9);
    await wait(1300);
    out.tabTerminal = { prevented: ev.defaultPrevented, focused: document.activeElement === ta, tail: (document.querySelector('.dock .xterm-rows')?.textContent || '').slice(-42) };
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
