(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const t = row('config.json'); if (!t) return 'missing';
  md(t); await wait(150);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', code: 'F4', keyCode: 115, bubbles: true, cancelable: true }));
  let ov = null;
  for (let i = 0; i < 200; i++) { await wait(30); ov = document.querySelector('.overlay'); if (ov?.querySelector('.cm-content')) break; }
  if (!ov) return 'no editor';
  const before = ov.querySelector('.cm-content').textContent.slice(0, 60);
  // Alt+Shift+F inside the editor
  const target = ov.querySelector('.cm-content');
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', keyCode: 70, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await wait(700);
  const after = ov.querySelector('.cm-content').textContent.slice(0, 80);
  const dirty = !!ov.querySelector('.dirty-dot');
  return JSON.stringify({ before, after, dirty });
})()
