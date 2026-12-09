(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  // direct IPC check
  try { out.ipc = (await window.api.local.complete({ cwd: 'L:/Проекты/FZ_SSH/.demo', prefix: 'cust' })).slice(0, 3); } catch (e) { out.ipc = 'err ' + e.message; }
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click();
  await wait(4200);
  const ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  const type = async (s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(20); } };
  const enter = () => ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  await type('cd ../.demo'); enter(); await wait(1500);
  out.prompt = document.querySelector('.term-toolbar .mono[title="Текущий каталог"]')?.textContent;
  await type('cust'); await wait(300);
  out.beforeTab = (document.querySelector('.xterm-rows')?.textContent || '').slice(-60);
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
  await wait(1500);
  out.afterTab = (document.querySelector('.xterm-rows')?.textContent || '').slice(-60);
  out.pop = !!document.querySelector('.sugg-pop');
  // now type the full name + space and run to prove the line is intact
  return JSON.stringify(out);
})()
