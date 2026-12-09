(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const info = await window.api.app.info();
    const out = { platform: info.platform, supports: info.supports, hasNetSection: [...document.querySelectorAll('.side-title span')].some((s) => s.textContent === 'Сеть') };
    const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
    out.fkeyLabel = btn ? btn.textContent.trim() : null;
    btn.click();
    await wait(4200);
    out.toolbar = document.querySelector('.term-toolbar .mono')?.textContent || null;
    out.promptSeen = (document.querySelector('.xterm-rows')?.textContent || '').includes('PS ');
    const ta = document.querySelector('.xterm-helper-textarea');
    ta.focus();
    for (const ch of 'pwd') { ta.dispatchEvent(new KeyboardEvent('keydown', { key: ch, code: 'Key' + ch.toUpperCase(), keyCode: ch.charCodeAt(0), bubbles: true, cancelable: true })); }
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
    await wait(2500);
    out.pwdOut = (document.querySelector('.xterm-rows')?.textContent || '').slice(-160);
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
