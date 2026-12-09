(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const out = {};

  // local command bar
  const bar = [...document.querySelectorAll('.cmdbar input')].find((i) => /Команда в текущем каталоге/.test(i.placeholder || ''));
  out.cmdbar = !!bar;
  if (bar) {
    bar.focus();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(bar, 'ls');
    bar.dispatchEvent(new Event('input', { bubbles: true }));
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
    await wait(3000);
    out.cmdOut = document.querySelector('.cmdbar-out')?.textContent?.slice(0, 120) || null;
  }

  // PHP formatting
  const t = row('test.php');
  if (!t) { out.php = 'file missing'; return JSON.stringify(out); }
  md(t);
  await wait(150);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', code: 'F4', keyCode: 115, bubbles: true, cancelable: true }));
  let ov = null;
  for (let i = 0; i < 200; i++) { await wait(30); ov = document.querySelector('.overlay'); if (ov?.querySelector('.cm-content')) break; }
  if (!ov) { out.php = 'no editor'; return JSON.stringify(out); }
  const before = ov.querySelector('.cm-content').textContent.slice(0, 60);
  ov.querySelector('.cm-content').dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', keyCode: 70, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await wait(2500);
  const after = ov.querySelector('.cm-content').textContent.slice(0, 120);
  out.php = { before, after };
  return JSON.stringify(out);
})()
