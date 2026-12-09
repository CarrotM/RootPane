(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const heads = () => [...document.querySelectorAll('.side-group-head')];
  out.before = heads().map((h) => h.textContent.replace(/\s+/g, ' ').trim());
  if (!heads().length) return JSON.stringify(out);
  // collapse first group
  heads()[0].click();
  await wait(600);
  out.collapsedClass = !!document.querySelector('.side-group.collapsed');
  out.itemsHidden = document.querySelectorAll('.side-group.collapsed .side-item').length;
  // expand back
  document.querySelector('.side-group.collapsed .side-group-head')?.click();
  await wait(500);
  out.expanded = !document.querySelector('.side-group.collapsed');
  return JSON.stringify(out);
})()
