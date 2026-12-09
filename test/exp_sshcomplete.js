(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (el, k, code, keyCode, extra = {}) => { const ev = new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }); el.dispatchEvent(ev); return ev; };
  const type = async (ta, s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(20); } };
  const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  side.click();
  await wait(3000);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(2800);
  const tas = [...document.querySelectorAll('.xterm-helper-textarea')];
  const ta = tas[tas.length - 1];
  ta.focus();
  await type(ta, 'chm');
  await wait(400);
  const before = [...document.querySelectorAll('.dock .xterm-rows')].pop()?.textContent?.slice(-40);
  const ev = key(ta, 'Tab', 'Tab', 9);
  await wait(2500);
  const after = [...document.querySelectorAll('.dock .xterm-rows')].pop()?.textContent?.slice(-60);
  return JSON.stringify({ prevented: ev.defaultPrevented, before, after });
})()
