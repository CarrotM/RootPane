(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const conn = [...document.querySelectorAll('.side-item')].find((i) => [...i.querySelectorAll('button')].some((b) => (b.getAttribute('title') || '').includes('Изменить профиль')));
    if (!conn) return 'no profile';
    [...conn.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Изменить')).click();
    await wait(900);
    const modal = document.querySelector('.modal');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const inputs = [...modal.querySelectorAll('input')];
    const nameInput = inputs.find((i) => (i.placeholder || '').includes('Production'));
    const sudoInput = inputs.find((i) => (i.placeholder || '').includes('хранится'));
    if (nameInput) { setter.call(nameInput, 'inst-check'); nameInput.dispatchEvent(new Event('input', { bubbles: true })); }
    if (sudoInput) { setter.call(sudoInput, 'inst-sudo'); sudoInput.dispatchEvent(new Event('input', { bubbles: true })); }
    await wait(500);
    [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent)).click();
    await wait(1600);
    const cfg = await window.api.settings.get();
    const got = cfg.connections[0];
    const sidebar = [...document.querySelectorAll('.side-item')].map((i) => i.textContent.trim()).filter((t) => t.includes('inst-check'));
    return JSON.stringify({ name: got.name, sudoPassword: got.sudoPassword, groupId: got.groupId, sidebar });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
