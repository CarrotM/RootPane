(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const out = {};
    const panesInfo = () => [...document.querySelectorAll('.pane')].map((p) => ({
      tab: p.querySelector('.tab.active .tab-label')?.textContent,
      uri: p.querySelector('.tab.active')?.title,
      names: [...p.querySelectorAll('.nm')].slice(0, 6).map((n) => n.textContent)
    }));
    const connect = async (i) => {
      md(document.querySelectorAll('.pane')[i].querySelector('.list-body'));
      await wait(400);
      const side = [...document.querySelectorAll('.side-item')].find((s) => s.textContent.includes('inst-check'));
      side.click();
      await wait(5000);
    };
    await connect(0);
    out.afterLeft = panesInfo();
    await connect(1);
    out.afterRight = panesInfo();
    out.dialog = document.querySelector('.modal') ? document.querySelector('.modal').textContent.slice(0, 120) : null;
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + e.message; }
})()
