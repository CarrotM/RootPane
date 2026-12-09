(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const items = [...document.querySelectorAll('.side-item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
  const conn = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  const btns = conn ? [...conn.querySelectorAll('button')].map((b) => b.getAttribute('title')) : [];
  btns[0] && conn.querySelectorAll('button')[1] ? conn.querySelectorAll('button')[1].click() : (conn && conn.querySelectorAll('button')[0].click());
  await wait(800);
  const modal = document.querySelector('.modal');
  return JSON.stringify({ items: items.slice(0, 8), btns, modal: !!modal, title: modal?.querySelector('.modal-head, .modal-title')?.textContent?.slice(0, 40) });
})()
