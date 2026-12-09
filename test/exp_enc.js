(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const out = {};
  const t = row('cp1251.txt');
  if (!t) return 'file missing';
  md(t); await wait(150); key('F3', 'F3', 114);
  await wait(1600);
  const ov = document.querySelector('.overlay');
  out.viewerText = ov?.querySelector('.cm-content')?.textContent?.slice(0, 40) || ov?.querySelector('.viewer-body')?.textContent?.slice(0, 40);
  const sel = ov?.querySelector('select');
  out.viewerEnc = sel?.value;
  key('Escape', 'Escape', 27); await wait(500);
  // editor convert
  md(row('cp1251.txt')); await wait(150); key('F4', 'F4', 115);
  await wait(1800);
  const eo = document.querySelector('.overlay');
  const esel = eo?.querySelector('select');
  out.editorEnc = esel?.value;
  out.editorText = eo?.querySelector('.cm-content')?.textContent?.slice(0, 30);
  if (esel) {
    esel.value = 'utf-8';
    esel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(500);
  }
  const saveBtn = [...(eo?.querySelectorAll('button') || [])].find((b) => /Сохранить/.test(b.textContent));
  saveBtn?.click();
  await wait(1500);
  out.saved = true;
  return JSON.stringify(out);
})()
