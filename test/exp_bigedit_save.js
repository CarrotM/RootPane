(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const target = row('bigdata_1g.csv');
  if (!target) return 'file not found';
  md(target);
  await wait(150);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', code: 'F4', keyCode: 115, bubbles: true, cancelable: true }));
  let ov = null;
  for (let i = 0; i < 300; i++) { await wait(30); ov = document.querySelector('.overlay'); if (ov?.querySelector('.cm-content')) break; }
  if (!ov) return 'no editor';
  const cm = ov.querySelector('.cm-content');
  cm.focus();
  cm.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'X' }));
  await wait(400);
  const dirty = !!ov.querySelector('.dirty-dot');
  const saveBtn = [...ov.querySelectorAll('button')].find((b) => b.textContent.includes('Сохранить страницу'));
  const t0 = performance.now();
  saveBtn.click();
  let msg = '';
  for (let i = 0; i < 1200; i++) {
    await wait(50);
    msg = ov.querySelector('.editor-status')?.textContent || '';
    if (msg.includes('сохранена') || msg.includes('Ошибка')) break;
  }
  return JSON.stringify({ dirtyBeforeSave: dirty, saveMs: Math.round(performance.now() - t0), msg: msg.slice(0, 140) });
})()
