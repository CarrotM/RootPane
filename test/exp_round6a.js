(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const localBtn = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Локальный терминал'));
    (localBtn || [...document.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').startsWith('Терминал'))).click();
    if (localBtn) await wait(400), localBtn.click();
    await wait(3000);
    const ta = document.querySelector('.term-xterm .xterm-helper-textarea') || document.querySelector('.xterm-helper-textarea');
    out.termOpen = !!ta;
    if (!ta) return JSON.stringify(out);
    ta.focus();
    const rows = () => document.querySelector('.term-xterm .xterm-rows')?.innerText || '';
    const before = rows();
    // Ctrl+C без выделения — должен прервать строку и вернуть приглашение
    const ev = new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'keyCode', { get: () => 67 });
    ta.dispatchEvent(ev);
    await wait(1200);
    const after = rows();
    out.hasCaretC = after.includes('^C');
    out.promptAfter = (after.match(/>/g) || []).length;
    out.beforeTail = before.slice(-40);
    out.afterTail = after.slice(-60);
    out.interruptType = typeof window.api.local.interrupt;
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
