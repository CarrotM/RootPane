(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    const list = document.querySelector('.pane:not(.inactive) .list-body');
    list.focus();
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('test.php'));
    if (row) { md(row); await wait(200); }
    press(list, 'F9', 'F9', 120);
    await wait(1200);
    out.f9DoesNothing = !document.querySelector('.overlay');
    press(list, 'F3', 'F3', 114);
    await wait(1600);
    out.f3Works = !!document.querySelector('.overlay');
    press(document.activeElement, 'Escape', 'Escape', 27);
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
