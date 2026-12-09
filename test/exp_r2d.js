(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const out = {};

  // PHP format
  const t = row('test.php');
  if (t) {
    md(t); await wait(150);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', code: 'F4', keyCode: 115, bubbles: true, cancelable: true }));
    let ov = null;
    for (let i = 0; i < 200; i++) { await wait(30); ov = document.querySelector('.overlay'); if (ov?.querySelector('.cm-content')) break; }
    if (ov) {
      const before = ov.querySelector('.cm-content').textContent.slice(0, 70);
      ov.querySelector('.cm-content').dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', keyCode: 70, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      await wait(3000);
      out.php = { before, after: ov.querySelector('.cm-content').textContent.slice(0, 140), err: ov.querySelector('.editor-status')?.textContent?.slice(0, 60) };
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      await wait(500);
    } else out.php = 'no editor';
  } else out.php = 'no file row';

  // bookmark drag: move "Третья" before "Первая"
  const items = [...document.querySelectorAll('.side-item')].filter((i) => /Первая|Вторая|Третья/.test(i.textContent));
  out.bookmarkOrderBefore = items.map((i) => i.textContent.replace(/\s+/g, ' ').trim().slice(0, 8));
  if (items.length === 3) {
    const dt = new DataTransfer();
    items[2].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    items[0].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    items[0].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await wait(800);
    const after = [...document.querySelectorAll('.side-item')].filter((i) => /Первая|Вторая|Третья/.test(i.textContent));
    out.bookmarkOrderAfter = after.map((i) => i.textContent.replace(/\s+/g, ' ').trim().slice(0, 8));
  }
  return JSON.stringify(out);
})()
