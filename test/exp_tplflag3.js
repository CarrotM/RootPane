(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('inst-check') || i.textContent.includes('testlocal') || i.textContent.includes('profile-saved'));
    if (!side) return 'no connection';
    side.click();
    await wait(3000);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
    await wait(2600);
    const tas = [...document.querySelectorAll('.xterm-helper-textarea')];
    const ta = tas[tas.length - 1];
    ta.focus();
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', keyCode: 112, bubbles: true, cancelable: true }));
    await wait(700);
    const input = document.querySelector('.tpl-search input');
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
    await wait(200);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38, bubbles: true, cancelable: true }));
    await wait(200);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
    await wait(2200);
    const tail = [...document.querySelectorAll('.dock .xterm-rows')].pop()?.textContent?.slice(-110);
    return JSON.stringify({ executedByEnter: /AUTO-RUN-OK/.test(tail || ''), tail });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
