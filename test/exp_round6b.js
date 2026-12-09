(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const item = [...document.querySelectorAll('.side-item')].find((s) => s.textContent.includes('inst-check') && s.closest('.side-section'));
    out.foundConn = !!item;
    if (item) item.click();
    await wait(6000);
    out.toast = [...document.querySelectorAll('.toast, .toast-item')].map((t) => t.textContent).join(' | ');
    out.leftTab = document.querySelector('.pane .tab.active')?.textContent || null;
    out.items = [...document.querySelectorAll('.pane')][0].querySelectorAll('.row').length;
    out.error = [...document.querySelectorAll('.pane .err, .pane .error')].map((e) => e.textContent).join(' | ') || null;
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
