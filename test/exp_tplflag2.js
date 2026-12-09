(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(4200);
    const rows = () => document.querySelector('.xterm-rows')?.textContent || '';
    const openPal = () => {
      const ta = document.querySelector('.xterm-helper-textarea');
      ta.focus();
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', keyCode: 112, bubbles: true, cancelable: true }));
    };
    // Shift+click on auto template -> executes (flag wins over the key)
    openPal();
    await wait(600);
    const auto = [...document.querySelectorAll('.tpl-item')].find((i) => i.textContent.includes('AUTO-RUN'));
    auto.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await wait(1800);
    out.shiftClickOnAutoExecuted = rows().includes('AUTO-RUN-OK');

    // Enter in the palette search field on an insert-only template -> insert only
    openPal();
    await wait(600);
    const input = document.querySelector('.tpl-search input');
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
    await wait(250);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
    await wait(900);
    const tail = rows().slice(-90);
    out.enterInsertedOnly = {
      lineShown: tail,
      executed: tail.includes('INSERT-ONLY-OK\n') || /\$ echo INSERT-ONLY-OK/.test(tail)
    };
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
