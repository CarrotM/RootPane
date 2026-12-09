(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    // open a local terminal once
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(4200);
    // 1) focus file manager and Shift+Tab -> terminal
    const list = document.querySelector('.pane:not(.inactive) .list-body') || document.querySelector('.pane .list-body');
    list.focus();
    out.focusBefore = document.activeElement.className;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, shiftKey: true, bubbles: true, cancelable: true }));
    await wait(600);
    out.afterFirst = { cls: document.activeElement.className, inDock: !!document.activeElement.closest('.dock, .xterm'), dockVisible: !!document.querySelector('.dock') };
    // 2) Shift+Tab from terminal -> file manager
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, shiftKey: true, bubbles: true, cancelable: true }));
    await wait(600);
    out.afterSecond = { cls: document.activeElement.className, isList: (document.activeElement.className || '').includes('list-body') };

    // 3) Tab in file manager still switches panes
    const paneIdx = () => [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'));
    const beforePane = paneIdx();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
    await wait(400);
    out.tabPaneSwitch = { before: beforePane, after: paneIdx() };

    // 4) Tab in terminal completes and keeps focus
    const ta = document.querySelector('.dock .xterm-helper-textarea');
    ta.focus();
    for (const ch of 'ls cust') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
    await wait(250);
    const ev = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true });
    ta.dispatchEvent(ev);
    await wait(1200);
    out.tabTerminal = { prevented: ev.defaultPrevented, focused: document.activeElement === ta, tail: (document.querySelector('.dock .xterm-rows')?.textContent || '').slice(-40) };
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
