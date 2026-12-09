(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const connect = async (pane, name) => {
      md(document.querySelectorAll('.pane')[pane].querySelector('.list-body'));
      await wait(350);
      const item = [...document.querySelectorAll('.side-item')].find((s) => s.textContent.trim() === name);
      item.click();
      await wait(5500);
    };
    await connect(1, 'inst-check-2');
    await connect(0, 'inst-check');
    const uriOf = (i) => document.querySelectorAll('.pane')[i].querySelector('.tab.active')?.title;
    const out = { uris: [uriOf(0), uriOf(1)] };
    const src = out.uris[0].replace('/srv/new', '/srv/readme.txt');
    const dst = out.uris[1];
    out.request = { src, dst };
    try {
      const r = await window.api.fs.transfer({ uris: [src], destUri: dst, mode: 'copy', policy: 'rename', opId: 'op_test_' + Date.now() });
      out.result = r;
    } catch (e) { out.error = e.message; }
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
