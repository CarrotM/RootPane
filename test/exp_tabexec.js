(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (el, k, code, keyCode, extra = {}) => { const ev = new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }); el.dispatchEvent(ev); return ev; };
  const type = async (ta, s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(15); } };
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click(); await wait(4200);
  const ta = document.querySelector('.xterm-helper-textarea'); ta.focus();
  await type(ta, 'cd ../.demo'); key(ta, 'Enter', 'Enter', 13); await wait(1500);
  await type(ta, 'cd pub'); await wait(150); key(ta, 'Tab', 'Tab', 9); await wait(1000);
  const completed = (document.querySelector('.xterm-rows')?.textContent || '').slice(-40);
  key(ta, 'Enter', 'Enter', 13); await wait(1500);
  const cwd = document.querySelector('.term-toolbar .mono[title="Текущий каталог"]')?.textContent;
  // dotfile
  await type(ta, 'cd ../'); key(ta, 'Enter', 'Enter', 13); await wait(1200);
  await type(ta, 'cat .en'); await wait(150); key(ta, 'Tab', 'Tab', 9); await wait(900);
  const dot = (document.querySelector('.xterm-rows')?.textContent || '').slice(-40);
  return JSON.stringify({ completed, cwdAfterEnter: cwd, dotfile: dot });
})()
