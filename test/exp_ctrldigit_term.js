(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(4000);
    // second local session
    [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell')).click();
    await wait(3500);
    const tabs = () => [...document.querySelectorAll('.dock-tab')];
    const out = { labels: tabs().map((t) => t.textContent.trim()), count: tabs().length };
    const ta = document.querySelector('.dock .xterm-helper-textarea');
    ta.focus();
    press(ta, '1', 'Digit1', 49, { ctrlKey: true });
    await wait(400);
    out.after1 = tabs().findIndex((t) => t.classList.contains('active'));
    press(document.activeElement, '2', 'Digit2', 50, { ctrlKey: true });
    await wait(400);
    out.after2 = tabs().findIndex((t) => t.classList.contains('active'));
    out.expectVisible = [...document.querySelectorAll('.dock .xterm-rows')].map((r) => r.closest('div[style]')?.style.display);
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
