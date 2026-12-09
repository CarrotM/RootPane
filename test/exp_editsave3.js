(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const conn = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  [...conn.querySelectorAll('button')].find((b) => b.getAttribute('title') === 'Изменить профиль').click();
  await wait(900);
  const modal = document.querySelector('.modal');
  if (!modal) return 'no modal';
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const inputs = [...modal.querySelectorAll('input')];
  out.inputs = inputs.map((i) => i.placeholder || i.type || '');
  const name = inputs.find((i) => (i.placeholder || '').includes('Production'));
  if (name) { setter.call(name, 'testlocal-EDITED'); name.dispatchEvent(new Event('input', { bubbles: true })); }
  const sudo = inputs.find((i) => (i.placeholder || '').includes('хранится'));
  if (sudo -S -p '') { setter.call(sudo, 'sudo-secret'); sudo.dispatchEvent(new Event('input', { bubbles: true })); }
  out.values = { name: name ? name.value : null, sudo: sudo ? sudo.value : null };
  const save = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
  out.saveFound = !!save;
  if (save) save.click();
  await wait(1600);
  out.closed = !document.querySelector('.modal');
  out.sidebar = [...document.querySelectorAll('.side-item')].map((i) => i.textContent.trim()).filter((t) => t.includes('testlocal'));
  return JSON.stringify(out);
})()
