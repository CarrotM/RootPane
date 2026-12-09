(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(4200);
    const ta = document.querySelector('.xterm-helper-textarea');
    const rows = () => document.querySelector('.xterm-rows')?.textContent || '';
    const openPal = async () => {
      ta.focus();
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', keyCode: 112, bubbles: true, cancelable: true }));
      await wait(600);
    };
    const item = (txt) => [...document.querySelectorAll('.tpl-item')].find((i) => i.textContent.includes(txt));

    // Shift+click on an auto-send template must EXECUTE (key no longer overrides the flag)
    await openPal();
    const auto = item('AUTO-RUN');
    auto.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await wait(1800);
    out.shiftClickOnAutoExecuted = rows().includes('AUTO-RUN-OK');

    // Enter on an insert-only template must only insert
    await openPal();
    item('Только вставка').dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
    await wait(900);
    out.enterOnInsertPersistsLine = rows().slice(-60);
    out.footer = document.querySelector('.tpl-foot')?.textContent?.slice(0, 90) || null;
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
