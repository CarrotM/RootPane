(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const out = {};
  // create a group
  const gbtn = [...document.querySelectorAll('.side-title .icon-btn')].find((b) => b.getAttribute('title') === 'Новая группа');
  out.hasGroupBtn = !!gbtn;
  if (gbtn) {
    gbtn.click();
    await wait(500);
    const inp = document.querySelector('.modal input.input');
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'Магазины');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(200);
      const create = [...document.querySelectorAll('.modal .btn.primary')].find((b) => /Создать/.test(b.textContent));
      create?.click();
      await wait(900);
    }
  }
  out.groupHeaders = [...document.querySelectorAll('.side-group-head')].map((h) => h.textContent.trim());
  // STEP with empty geometry -> error message, no crash
  const r = row('empty.step');
  if (r) {
    md(r); await wait(200);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
    await wait(3500);
    out.step = { canvas: !!document.querySelector('.model-view canvas'), hud: document.querySelector('.model-hud')?.textContent?.slice(0, 90) };
  }
  return JSON.stringify(out);
})()
