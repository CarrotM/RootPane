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
    await wait(500);
    const typed = pathInput && pathInput.value;
    const saveBtn = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
    saveBtn.click();
    await wait(1500);
    const cfg = await window.api.settings.get();
    return JSON.stringify({ typed, stored: cfg.connections[0].defaultPath });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
