(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const items = [...document.querySelectorAll('.side-item')];
    const conn = items.find((i) => [...i.querySelectorAll('button')].some((b) => (b.getAttribute('title') || '').includes('Изменить профиль')));
    [...conn.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Изменить')).click();
    await wait(900);
    const modal = document.querySelector('.modal');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    // auth select -> password, keyPath cleared, defaultPath set, template command edited
    const sels = [...modal.querySelectorAll('select')];
    const authSel = sels.find((s) => [...s.options].some((o) => o.value === 'password'));
    if (authSel) { authSel.value = 'password'; authSel.dispatchEvent(new Event('change', { bubbles: true })); }
    const inputs = [...modal.querySelectorAll('input')];
    const pathInput = inputs.find((i) => (i.placeholder || '').includes('/var/www'));
    if (pathInput) { setter.call(pathInput, '/srv/app'); pathInput.dispatchEvent(new Event('input', { bubbles: true })); }
    const tplInputs = inputs.filter((i) => modal.textContent.includes('Шаблоны') && i.value && (i.value.includes('ls') || i.value.includes('php') || i.value.includes('tail') || i.value.includes('git')));
    const tpl = tplInputs[tplInputs.length - 1];
    if (tpl) { setter.call(tpl, 'echo TEMPLATE-EDITED'); tpl.dispatchEvent(new Event('input', { bubbles: true })); }
    await wait(300);
    out.typed = { auth: authSel && authSel.value, path: pathInput && pathInput.value, tpl: tpl && tpl.value };
    const saveBtn = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
    saveBtn.click();
    await wait(1500);
    const cfg = await window.api.settings.get();
    const got = cfg.connections[0];
    out.stored = { auth: got.auth, defaultPath: got.defaultPath, templates: (got.templates || []).map((t) => t.command).slice(-3) };
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
