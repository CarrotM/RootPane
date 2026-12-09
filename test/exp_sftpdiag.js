(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const panes = [...document.querySelectorAll('.pane')];
    const info = panes.map((p) => ({
      cls: p.className,
      tab: p.querySelector('.tab.active .tab-label')?.textContent,
      names: [...p.querySelectorAll('.nm')].slice(0, 12).map((n) => n.textContent),
      body: p.querySelector('.list-body') ? 'yes' : 'no'
    }));
    const side = [...document.querySelectorAll('.side-item')].map((s) => s.textContent.trim()).slice(0, 8);
    return JSON.stringify({ info, side, overlay: !!document.querySelector('.overlay') });
  } catch (e) { return 'ERR ' + e.message; }
})()
