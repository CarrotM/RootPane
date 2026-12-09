(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const key = (el, k, code, keyCode, extra = {}) => { const ev = new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }); el.dispatchEvent(ev); return ev; };
  const type = async (ta, s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(15); } };

  // ---------- local ----------
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click();
  await wait(4200);
  let ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  await type(ta, 'cd ../.demo'); key(ta, 'Enter', 'Enter', 13); await wait(1500);
  await type(ta, 'ls customers'); await wait(200);
  key(ta, 'Tab', 'Tab', 9); await wait(1200);
  out.localFile = (document.querySelector('.xterm-rows')?.textContent || '').slice(-40);
  // path completion inside a subfolder
  await type(ta, ' '); await wait(100);
  await type(ta, 'public/ban'); await wait(200);
  key(ta, 'Tab', 'Tab', 9); await wait(1200);
  out.localPath = (document.querySelector('.xterm-rows')?.textContent || '').slice(-48);

  // ---------- SSH ----------
  const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  side.click();
  await wait(3000);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(2800);
  const tas = [...document.querySelectorAll('.xterm-helper-textarea')];
  ta = tas[tas.length - 1];
  ta.focus();
  await type(ta, 'chm'); await wait(300);
  const ev = key(ta, 'Tab', 'Tab', 9);
  await wait(2000);
  out.ssh = { prevented: ev.defaultPrevented, tail: (document.querySelector('.dock .xterm-rows')?.textContent || '').slice(-60) };
  return JSON.stringify(out);
})()
