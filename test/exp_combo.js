(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    // open settings -> keys
    press(window, ',', 'Comma', 188, { ctrlKey: true });
    await wait(700);
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Клавиши').click();
    await wait(400);
    const row = [...document.querySelectorAll('.keys-row')].find((r) => r.querySelector('.keys-label')?.textContent.includes('Просмотр'));
    const cap = row.querySelector('button.keycap');
    out.before = cap.textContent.trim();
    cap.click();
    await wait(250);

    // real key sequence: Control, Shift, then M
    press(window, 'Control', 'ControlLeft', 17, { ctrlKey: true });
    await wait(120);
    out.afterCtrl = row.querySelector('button.keycap').textContent.trim();
    press(window, 'Shift', 'ShiftLeft', 16, { ctrlKey: true, shiftKey: true });
    await wait(120);
    out.afterShift = row.querySelector('button.keycap').textContent.trim();
    press(window, 'm', 'KeyM', 77, { ctrlKey: true, shiftKey: true });
    await wait(700);
    out.afterM = row.querySelector('button.keycap').textContent.trim();
    const cfg = await window.api.settings.get();
    out.stored = cfg.keys && cfg.keys.view;

    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Готово').click();
    await wait(500);

    // trigger Ctrl+Shift+M -> viewer
    const list = document.querySelector('.pane:not(.inactive) .list-body');
    list.focus();
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const file = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('test.php'));
    if (file) { md(file); await wait(200); }
    press(list, 'M', 'KeyM', 77, { ctrlKey: true, shiftKey: true });
    await wait(1500);
    out.opensViewer = !!document.querySelector('.overlay');
    press(document.activeElement, 'Escape', 'Escape', 27);
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
