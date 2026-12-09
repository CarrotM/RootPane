(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const press = (el, key, code, keyCode, extra = {}) => {
      const ev = new KeyboardEvent('keydown', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
      (el || document.activeElement || window).dispatchEvent(ev);
      return ev;
    };
    const openKeysTab = async () => {
      press(window, ',', 'Comma', 188, { ctrlKey: true });
      await wait(700);
      [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Клавиши').click();
      await wait(400);
    };
    await openKeysTab();
    const row = [...document.querySelectorAll('.keys-row')].find((r) => r.querySelector('.keys-label')?.textContent.includes('Справка'));
    row.querySelector('button.keycap').click();
    await wait(200);
    press(window, 'h', 'KeyH', 72, { ctrlKey: true, altKey: true });
    await wait(700);
    out.captured = row.querySelector('button.keycap').textContent.trim();
    const cfg = await window.api.settings.get();
    out.storedHelp = cfg.keys && cfg.keys.help;
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Готово').click();
    await wait(500);

    // trigger the custom combination
    press(document.body, 'h', 'KeyH', 72, { ctrlKey: true, altKey: true });
    await wait(900);
    out.helpOpened = !!document.querySelector('.modal');
    out.helpTitle = document.querySelector('.modal')?.textContent?.slice(0, 30);
    press(window, 'Escape', 'Escape', 27);
    await wait(500);

    // single reset via the row button
    await openKeysTab();
    const row2 = [...document.querySelectorAll('.keys-row')].find((r) => r.querySelector('.keys-label')?.textContent.includes('Справка'));
    [...row2.querySelectorAll('button')].find((b) => b.getAttribute('title') === 'Сбросить').click();
    await wait(700);
    const cfg2 = await window.api.settings.get();
    out.afterSingleReset = cfg2.keys;
    out.uiSpec = row2.querySelector('button.keycap').textContent.trim();
    [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'Готово').click();
    await wait(400);
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
