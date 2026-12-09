(() => JSON.stringify({
  heads: [...document.querySelectorAll('.side-group-head')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()),
  collapsed: [...document.querySelectorAll('.side-group.collapsed')].map((g) => g.querySelector('.side-group-head')?.textContent.trim()),
  visibleItemsInCollapsed: document.querySelectorAll('.side-group.collapsed .side-item').length
}))()
