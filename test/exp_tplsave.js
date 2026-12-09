(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const conn = [...document.querySelectorAll('.side-item')].find((i) => [...i.querySelectorAll('button')].some((b) => (b.getAttribute('title') || '').includes('Изменить профиль')));
    [...conn.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Изменить')).click();
    await wait(900);
    const modal = document.querySelector('.modal');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const inputs = [...modal.querySelectorAll('input')];
    const pathInput = inputs.find((i) => (i.placeholder || '').includes('/var/www'));
    if (pathInput) { setter.call(pathInput, '/srv/new'); pathInput.dispatchEvent(new Event('input', { bubbles: true })); }
    const cmd = inputs.find((i) => i.value === 'php -v');
    if (cmd) { setter.call(cmd, 'php -m'); cmd.dispatchEvent(new Event('input', { bubbles: true })); }
    const saveBtn = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
    saveBtn.click();
    await wait(1500);
    const cfg = await window.api.settings.get();
    const got = cfg.connections[0];
    return JSON.stringify({ defaultPath: got.defaultPath, templates: (got.templates || []).map((t) => t.name + '=' + t.command) });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
