(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const key = (el, k, code, keyCode, extra = {}) => {
    const ev = new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra });
    el.dispatchEvent(ev);
    return ev;
  };
  // local PowerShell
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click();
  await wait(4200);
  const ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  for (const ch of 'cd ../.demo') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
  key(ta, 'Enter', 'Enter', 13);
  await wait(1600);
  for (const ch of 'cust') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
  await wait(200);

  const activeBefore = document.activeElement === ta;
  const paneBefore = [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'));
  const evTab = key(ta, 'Tab', 'Tab', 9);
  await wait(1200);
  out.tab = {
    defaultPrevented: evTab.defaultPrevented,
    focusStillTerminal: document.activeElement === ta,
    activeBefore,
    paneBefore,
    paneAfter: [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive')),
    completed: (document.querySelector('.xterm-rows')?.textContent || '').includes('customers.csv')
  };

  const evShift = key(ta, 'Tab', 'Tab', 9, { shiftKey: true });
  await wait(500);
  out.shiftTab = {
    defaultPrevented: evShift.defaultPrevented,
    pane: [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'))
  };

  // back to terminal pane and press F1
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, shiftKey: true, bubbles: true, cancelable: true }));
  await wait(400);
  ta.focus();
  for (const ch of 'docker ') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
  await wait(300);
  const evF1 = key(ta, 'F1', 'F1', 112);
  await wait(600);
  out.f1 = { defaultPrevented: evF1.defaultPrevented, pop: !!document.querySelector('.sugg-pop'), helpDialog: !!document.querySelector('.modal') };
  return JSON.stringify(out);
})()
