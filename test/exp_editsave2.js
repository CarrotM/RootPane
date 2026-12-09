(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const conn = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  const btns = [...conn.querySelectorAll('button')];
  btns.find((b) => b.getAttribute('title') === 'Изменить профиль').click();
  await wait(800);
  const modal = document.querySelector('.modal');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const inputs = [...modal.querySelectorAll('input.input')];
  const name = inputs.find((i) => (i.placeholder || '').includes('Production'));
  if (name) { setter.call(name, 'testlocal-EDITED'); name.dispatchEvent(new Event('input', { bubbles: true })); }
  const sudo = inputs.find((i) => (i.placeholder || '').includes('хранится в профиле'));
  if (sudo -S -p '') { setter.call(sudo, 'sudo-secret'); sudo.dispatchEvent(new Event('input', { bubbles: true })); }
  await wait(300);
  const values = { name: name?.value, sudo: sudo?.value };
  const save = [...modal.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Сохранить');
  save.click();
  await wait(1500);
  return JSON.stringify({ values, modalClosed: !document.querySelector('.modal'), sidebar: [...document.querySelectorAll('.side-item')].some((i) => i.textContent.includes('testlocal-EDITED')) });
})()
