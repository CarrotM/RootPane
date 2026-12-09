(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const key = (el, k, code, keyCode, extra = {}) => {
    const ev = new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
    el.dispatchEvent(ev);
    return ev;
  };
  const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  side.click();
  await wait(3000);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(2600);
  const tas = [...document.querySelectorAll('.xterm-helper-textarea')];
  const ta = tas[tas.length - 1];
  ta.focus();
  for (const ch of 'chm') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
  await wait(400);
  const evTab = key(ta, 'Tab', 'Tab', 9);
  await wait(1600);
  out.tab = { defaultPrevented: evTab.defaultPrevented, focusStill: document.activeElement === ta };
  out.line = document.querySelector('.dock .xterm-rows')?.textContent?.slice(-40);
  // popover open (F1) then Tab again
  key(ta, 'F1', 'F1', 112);
  await wait(500);
  const evTab2 = key(ta, 'Tab', 'Tab', 9);
  await wait(600);
  out.tabWithPop = { defaultPrevented: evTab2.defaultPrevented, focusStill: document.activeElement === ta };
  return JSON.stringify(out);
})()
