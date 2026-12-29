export type ActionId =
  | 'view' | 'edit' | 'copy' | 'move' | 'mkdir' | 'delete' | 'rename' | 'refresh'
  | 'search' | 'terminal' | 'newTab' | 'closeTab' | 'selectAll' | 'toggleHidden'
  | 'swapPanes' | 'toggleLayout' | 'settings' | 'parent' | 'help' | 'newFile'
  | 'archive' | 'extract' | 'bookmark' | 'open';

export type ActionDef = { id: ActionId; label: string; group: string; def: string };

export const ACTIONS: ActionDef[] = [
  { id: 'open', label: 'Открыть / войти в папку', group: 'Навигация', def: 'Enter' },
  { id: 'parent', label: 'На уровень выше (..)', group: 'Навигация', def: 'Backspace' },
  { id: 'refresh', label: 'Обновить панель', group: 'Навигация', def: 'Ctrl+R' },
  { id: 'selectAll', label: 'Выделить всё', group: 'Навигация', def: 'Ctrl+A' },
  { id: 'toggleHidden', label: 'Скрытые файлы', group: 'Навигация', def: 'Ctrl+H' },
  { id: 'swapPanes', label: 'Обменять панели', group: 'Панели', def: 'Ctrl+U' },
  { id: 'toggleLayout', label: 'Одна / две панели', group: 'Панели', def: 'Ctrl+Shift+L' },
  { id: 'newTab', label: 'Новая вкладка', group: 'Панели', def: 'Ctrl+T' },
  { id: 'closeTab', label: 'Закрыть вкладку', group: 'Панели', def: 'Ctrl+W' },
  { id: 'view', label: 'Просмотр', group: 'Файлы', def: 'F3' },
  { id: 'edit', label: 'Редактировать', group: 'Файлы', def: 'F4' },
  { id: 'newFile', label: 'Новый файл', group: 'Файлы', def: 'Shift+F4' },
  { id: 'copy', label: 'Копировать в другую панель', group: 'Файлы', def: 'F5' },
  { id: 'move', label: 'Переместить в другую панель', group: 'Файлы', def: 'F6' },
  { id: 'mkdir', label: 'Новая папка', group: 'Файлы', def: 'F7' },
  { id: 'rename', label: 'Переименовать', group: 'Файлы', def: 'F2' },
  { id: 'delete', label: 'Удалить', group: 'Файлы', def: 'F8' },
  { id: 'archive', label: 'Создать архив', group: 'Файлы', def: 'Ctrl+Shift+A' },
  { id: 'extract', label: 'Распаковать', group: 'Файлы', def: 'Ctrl+Shift+E' },
  { id: 'bookmark', label: 'Добавить в избранное', group: 'Сервис', def: 'Ctrl+D' },
  { id: 'search', label: 'Поиск файлов', group: 'Сервис', def: 'Alt+F7' },
  { id: 'terminal', label: 'Режим: файлы + терминал / только терминал / только файлы', group: 'Панели', def: 'Ctrl+O' },
  { id: 'settings', label: 'Настройки', group: 'Сервис', def: 'Ctrl+,' },
  { id: 'help', label: 'Справка по клавишам', group: 'Сервис', def: 'F1' }
];

export const DEFAULT_KEYS: Record<string, string> = Object.fromEntries(ACTIONS.map((a) => [a.id, a.def]));

export function currentKeys(overrides?: Record<string, string>): Record<string, string> {
  return { ...DEFAULT_KEYS, ...(overrides || {}) };
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test((navigator as any).platform || navigator.userAgent || '');
const MOD_ORDER = ['Cmd', 'Ctrl', 'Alt', 'Shift'];

function normKey(k: string): string {
  if (!k) return '';
  if (k === ' ') return 'Space';
  if (k.length === 1) return k.toUpperCase();
  const map: Record<string, string> = {
    esc: 'Escape', escape: 'Escape', del: 'Delete', ins: 'Insert', enter: 'Enter',
    backspace: 'Backspace', tab: 'Tab', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
    plus: '+', space: 'Space', ' ': 'Space'
  };
  const low = k.toLowerCase();
  if (map[low]) return map[low];
  if (/^f\d{1,2}$/i.test(k)) return k.toUpperCase();
  return k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1);
}

export function formatSpec(spec: string): string {
  const out = String(spec || '').split('+').map((p) => normKey(p.trim())).join('+');
  return IS_MAC ? out.replace(/Ctrl/g, 'Cmd') : out;
}

export function eventSpec(e: KeyboardEvent | React.KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  else if (e.metaKey) parts.push(IS_MAC ? 'Cmd' : 'Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(normKey(physicalKey(e)));
  return parts.join('+');
}

/**
 * Shortcuts follow the physical key, so Ctrl+O / Alt+F7 keep working when the
 * Russian layout produces 'щ' / Cyrillic letters in e.key.
 */
function physicalKey(e: KeyboardEvent | React.KeyboardEvent): string {
  const code = (e as any).code as string | undefined;
  if (code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (code === 'Space') return 'Space';
  }
  return e.key;
}

function canon(spec: string): string {
  return String(spec || '').split('+').map((p) => normKey(p.trim())).map((p) => (p === 'Cmd' ? 'Ctrl' : p)).join('+');
}
export function matchSpec(e: KeyboardEvent | React.KeyboardEvent, spec: string): boolean {
  if (!spec) return false;
  return canon(spec) === canon(eventSpec(e));
}

export function resolveAction(e: KeyboardEvent | React.KeyboardEvent, keys: Record<string, string>): ActionId | null {
  for (const a of ACTIONS) {
    const spec = keys[a.id];
    if (spec && matchSpec(e, spec)) return a.id;
  }
  return null;
}

export function keyParts(spec: string): string[] {
  return formatSpec(spec).split('+');
}

export function conflicts(keys: Record<string, string>): Record<string, string[]> {
  const bySpec: Record<string, string[]> = {};
  for (const a of ACTIONS) {
    const s = keys[a.id] || '';
    if (!s) continue;
    bySpec[s] = bySpec[s] || [];
    bySpec[s].push(a.id);
  }
  const out: Record<string, string[]> = {};
  for (const [s, ids] of Object.entries(bySpec)) if (ids.length > 1) out[s] = ids;
  return out;
}
