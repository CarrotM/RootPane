(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const out = {};
  // STEP through occt
  md(row('empty.step')); await wait(200);
  key('F3', 'F3', 114); await wait(5000);
  out.step = document.querySelector('.model-hud')?.textContent?.slice(0, 60);
  key('Escape', 'Escape', 27); await wait(500);
  // terminal persistence
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click(); await wait(4200);
  const ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  for (const ch of 'echo KEEP-ME') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  await wait(1500);
  const rows = () => document.querySelector('.xterm-rows')?.textContent || '';
  out.before = rows().includes('KEEP-ME');
  key('o', 'KeyO', 79, { ctrlKey: true }); await wait(500);
  key('o', 'KeyO', 79, { ctrlKey: true }); await wait(900);
  out.after = rows().includes('KEEP-ME');
  out.groups = [...document.querySelectorAll('.side-group-head')].map((h) => h.textContent.trim());
  return JSON.stringify(out);
})()
