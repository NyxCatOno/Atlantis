// 使用者可省略希臘文的氣符、重音和下標，字尾 ς 和字中的 σ 視為同一字母。
export function fold(text) {
  return text.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replaceAll('ς', 'σ').replace(/[’']/g, '').trim();
}

export function matchingViews(places, input) {
  const query = fold(input);
  if (/^#?\d+$/.test(query)) {
    const id = Number(query.replace('#', ''));
    return id > 0 && id <= places.length ? [id - 1] : [];
  }
  const parts = query.split(/\s+/);
  const found = [];
  places.forEach(({ name, english }, index) => {
    const key = fold(name + ' ' + english);
    if (parts.every((part) => key.includes(part))) found.push(index);
  });
  return found;
}

export default function viewSearch(places, menu) {
  const panel = document.getElementById('views');
  const search = document.getElementById('view-search');
  const empty = document.getElementById('no-views');
  const items = Array.from(menu.children);
  let results = items;
  let selected;
  function filter() {
    const ids = matchingViews(places, search.value);
    const shown = new Set(ids);
    items.forEach((item, i) => { item.hidden = !shown.has(i); });
    results = ids.map((i) => items[i]);
    empty.hidden = results.length > 0;
    menu.scrollTop = 0;
  }
  search.addEventListener('input', filter);
  function toggle(open, index) {
    panel.hidden = !open;
    menu.hidden = !open;
    if (!open) return;
    selected = items[index];
    search.value = '';
    filter();
    if (matchMedia('(pointer: fine)').matches) search.focus({ preventScroll: true });
    else items[index].focus({ preventScroll: true });
    items[index].scrollIntoView({ block: 'nearest' });
  }
  function handle(e) {
    if (e.isComposing) return true;
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault();
      const start = e.target === search && !search.value ? selected : document.activeElement;
      const current = results.indexOf(start);
      const down = e.code === 'ArrowDown';
      const next = current < 0 ? (down ? 0 : results.length - 1) : current + (down ? 1 : -1);
      (results[next] ?? search).focus();
      return true;
    }
    if (e.target === search) {
      if (e.key === 'Enter') {
        e.preventDefault();
        (search.value.trim() ? results[0] : selected)?.click();
      }
      return true;
    }
    if (panel.contains(e.target) && e.key.length === 1 && e.key.trim()) {
      e.preventDefault();
      search.focus();
      search.value += e.key;
      filter();
      return true;
    }
    return false;
  }
  return { toggle, handle };
}
