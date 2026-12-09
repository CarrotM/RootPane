(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('inst-check') || i.textContent.includes('testlocal') || i.textContent.includes('profile-saved'));
    if (!side) return 'no connection';
    side.click();
    await wait(3000);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', keyCode: 79, ctrlKey: true, bubbles: true, cancelable: true }));
    await wait(2800);
    const tas = [...document.querySelectorAll('.xterm-helper-textarea')];
    const ta = tas[tas.length - 1];
    ta.focus();
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', keyCode: 112, bubbles: true, cancelable: true }));
    await wait(700);
    out.opened = !!document.querySelector('.tpl-pop');
    out.items = [...document.querySelectorAll('.tpl-item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
    const auto = [...document.querySelectorAll('.tpl-item')].find((i) => i.textContent.includes('AUTO-RUN'));
    if (auto) auto.click();
    await wait(2500);
    out.sshOut = [...document.querySelectorAll('.dock .xterm-rows')].pop()?.textContent?.slice(-120);
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
