(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const out = {};
  const r = row('empty.step');
  if (r) {
    md(r); await wait(200);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
    await wait(5000);
    out.step = document.querySelector('.model-hud')?.textContent?.slice(0, 120);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    await wait(400);
  }
  // editor Ctrl+F
  const f = row('test.php');
  if (f) {
    md(f); await wait(200);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', code: 'F4', keyCode: 115, bubbles: true, cancelable: true }));
    await wait(1500);
    const cm = document.querySelector('.cm-content');
    cm?.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true }));
    await wait(600);
    out.editorFind = !!document.querySelector('.cm-search, .cm-panel');
  }
  return JSON.stringify(out);
})()
