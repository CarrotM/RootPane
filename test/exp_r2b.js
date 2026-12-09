(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: k === 'F7' ? 118 : (k === 'o' ? 79 : 9), bubbles: true, cancelable: true, ...extra }));
  const out = {};
  // Ctrl+O toggles dock
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(800);
  out.dockOpened = !!document.querySelector('.dock');
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(600);
  out.dockClosed = !document.querySelector('.dock');

  // PowerShell: completion + Ctrl+V
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click();
  await wait(4200);
  const ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  const type = async (s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(25); } };
  const enter = () => ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  await type('cd ../.demo');
  enter();
  await wait(1500);
  await type('cust');
  await wait(250);
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
  await wait(1200);
  out.afterTab = document.querySelector('.xterm-rows')?.textContent?.slice(-60);
  // paste
  await window.api.app.copy('echo PASTED');
  await wait(200);
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', keyCode: 86, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(600);
  out.afterPaste = document.querySelector('.xterm-rows')?.textContent?.slice(-60);
  return JSON.stringify(out);
})()
