(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click();
  await wait(4200);
  const ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  const type = async (s) => { for (const ch of s) { ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); await wait(20); } };
  const enter = () => ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  await type('cd ../.demo'); enter(); await wait(1400);
  await type('echo MARKER-XYZ'); enter(); await wait(1200);
  const rows = () => document.querySelector('.xterm-rows')?.textContent || '';
  out.markerBefore = rows().includes('MARKER-XYZ');
  // hide / show with Ctrl+O
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(600);
  out.hidden = getComputedStyle(document.querySelector('.dock').parentElement).display === 'none';
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(800);
  out.visibleAgain = getComputedStyle(document.querySelector('.dock').parentElement).display !== 'none';
  out.markerAfter = rows().includes('MARKER-XYZ');

  // Tab inside terminal must complete, not switch panes
  const activeBefore = [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'));
  ta.focus();
  await type('cust');
  await wait(200);
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
  await wait(1200);
  const activeAfter = [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'));
  out.tab = { activeBefore, activeAfter, tail: rows().slice(-40) };
  // Shift+Tab switches panes
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, shiftKey: true, bubbles: true, cancelable: true }));
  await wait(500);
  out.shiftTab = [...document.querySelectorAll('.pane')].findIndex((p) => !p.className.includes('inactive'));
  return JSON.stringify(out);
})()
