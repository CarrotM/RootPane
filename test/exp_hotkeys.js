(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    // open settings
    press(window, ',', 'Comma', 188, { ctrlKey: true });
    await wait(700);
    out.settingsOpen = !!document.querySelector('.modal');
    const tabs = [...document.querySelectorAll('.modal button')];
    tabs.find((b) => b.textContent.trim() === 'Клавиши').click();
    await wait(400);
    const rows = [...document.querySelectorAll('.keys-row')];
    const viewRow = rows.find((r) => r.querySelector('.keys-label')?.textContent.includes('Просмотр'));
    out.viewRowFound = !!viewRow;
    const capBtn = viewRow.querySelector('button.keycap');
    out.before = capBtn.textContent.trim();
    capBtn.click();
    await wait(250);
    press(window, 'F9', 'F9', 120);
    await wait(700);
    out.afterCap = viewRow.querySelector('button.keycap').textContent.trim();
    const cfg1 = await window.api.settings.get();
    out.storedView = cfg1.keys && cfg1.keys.view;
    // close settings
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Готово').click();
    await wait(600);
    out.closed = !document.querySelector('.modal');

    // press F9 with a code file selected -> viewer should open
    const list = document.querySelector('.pane:not(.inactive) .list-body');
    list.focus();
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('test.php'));
    if (row) { md(row); await wait(200); }
    press(list, 'F9', 'F9', 120);
    await wait(1500);
    out.f9OpensViewer = !!document.querySelector('.overlay');
    press(document.activeElement, 'Escape', 'Escape', 27);
    await wait(500);

    // reset all
    press(window, ',', 'Comma', 188, { ctrlKey: true });
    await wait(700);
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Клавиши').click();
    await wait(400);
    [...document.querySelectorAll('.modal button')].find((b) => /Сбросить всё/.test(b.textContent)).click();
    await wait(700);
    const cfg2 = await window.api.settings.get();
    out.keysAfterReset = cfg2.keys;
    const viewRow2 = [...document.querySelectorAll('.keys-row')].find((r) => r.querySelector('.keys-label')?.textContent.includes('Просмотр'));
    out.viewAfterReset = viewRow2.querySelector('button.keycap').textContent.trim();
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Готово').click();
    await wait(600);
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
