import { Entry, Settings, TabState } from '../types';
import { parentUri } from './uri';

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
type Cache = { entries: any; filter: string; sortBy: string; sortDir: string; hidden: boolean; dirsFirst: boolean; out: Entry[] };
const cache = new Map<string, Cache>();

export function computeView(tab: TabState, settings: Settings): Entry[] {
  const hit = cache.get(tab.id);
  if (hit && hit.entries === tab.entries && hit.filter === tab.filter && hit.sortBy === tab.sortBy && hit.sortDir === tab.sortDir && hit.hidden === settings.ui.showHidden && hit.dirsFirst === settings.ui.dirsFirst) {
    return hit.out;
  }
  let list = tab.entries.filter((e) => settings.ui.showHidden || !e.hidden);
  const f = tab.filter.trim().toLowerCase();
  if (f) list = list.filter((e) => e.name.toLowerCase().includes(f));
  const dir = tab.sortDir === 'asc' ? 1 : -1;
  const key = tab.sortBy;
  const sorted = [...list].sort((a, b) => {
    if (settings.ui.dirsFirst && a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    let r = 0;
    if (key === 'name') r = collator.compare(a.name, b.name);
    else if (key === 'size') r = (a.isDir ? -1 : a.size) - (b.isDir ? -1 : b.size);
    else if (key === 'mtime') r = a.mtime - b.mtime;
    else if (key === 'ext') r = (a.ext || '').localeCompare(b.ext || '');
    return r * dir;
  });
  const parent = parentUri(tab.uri);
  const rows: Entry[] = [];
  if (parent && parent !== tab.uri) {
    rows.push({ name: '..', uri: parent, isDir: true, size: 0, mtime: 0, hidden: false, synthetic: true });
  }
  const out = [...rows, ...sorted];
  if (cache.size > 24) cache.clear();
  cache.set(tab.id, { entries: tab.entries, filter: tab.filter, sortBy: tab.sortBy, sortDir: tab.sortDir, hidden: settings.ui.showHidden, dirsFirst: settings.ui.dirsFirst, out });
  return out;
}
