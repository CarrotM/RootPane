(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    md(document.querySelectorAll('.pane')[0].querySelector('.list-body'));
    await wait(300);
    [...document.querySelectorAll('.side-item')].find((s) => s.textContent.includes('inst-check')).click();
    await wait(5500);
    const out = {};
    out.spaceSftp = document.querySelector('.pane .space-wrap')?.textContent || null;
    out.spaceBarCount = document.querySelectorAll('.pane .spacebar').length;
    // sessions collapse
    const secTitle = [...document.querySelectorAll('.side-title')].find((t) => t.textContent.includes('Активные SFTP'));
    out.sessionsVisibleBefore = document.querySelectorAll('.side-section .side-item .lbl').length;
    const headsCount = () => [...document.querySelectorAll('.side-item')].filter((i) => i.textContent.includes('inst-check') && i.closest('.side-section') && i.querySelector('.ico')).length;
    secTitle.querySelector('button[title="Свернуть"], button[title="Развернуть"]').click();
    await wait(700);
    const after = document.querySelectorAll('.side-section .side-item').length;
    out.sessionsVisibleAfter = after;
    const st = await window.api.settings.get();
    out.sessionsCollapsed = st.ui.sessionsCollapsed;
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
