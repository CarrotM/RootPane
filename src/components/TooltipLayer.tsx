import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { currentKeys, formatSpec } from '../lib/keys';

type Tip = { name: string; desc?: string; keys: string[]; rect: DOMRect };

const HOTKEY_ACTION: Record<string, string> = {
  'toolbar.view': 'view',
  'toolbar.edit': 'edit',
  'toolbar.copy': 'copy',
  'toolbar.move': 'move',
  'toolbar.mkdir': 'mkdir',
  'toolbar.delete': 'delete',
  'toolbar.extract': 'extract',
  'view.mode': 'terminal',
  'pane.single': 'toggleLayout',
  'pane.swap': 'swapPanes',
  'files.hidden': 'toggleHidden',
  'files.refresh': 'refresh',
  'files.search': 'search',
  'title.search': 'search',
  'title.settings': 'settings',
  'title.sidebar': '',
  'term.suggest': ''
};

const DESCRIPTIONS: Record<string, string> = {
  'toolbar.view': 'Открыть выбранный файл для просмотра',
  'toolbar.edit': 'Открыть файл в редакторе',
  'toolbar.copy': 'Скопировать выбранное в другую панель',
  'toolbar.move': 'Переместить выбранное в другую панель',
  'toolbar.mkdir': 'Создать новую папку',
  'toolbar.delete': 'Удалить выбранные файлы',
  'toolbar.extract': 'Распаковать выбранный архив',
  'toolbar.ssh': 'Дублировать текущее подключение и каталог или выбрать новое подключение',
  'toolbar.localterm': 'Открыть локальный терминал в текущем каталоге',
  'view.mode': 'Файлы и терминал / только терминал / только файлы',
  'pane.single': 'Показать одну панель на всю ширину или вернуть две',
  'pane.swap': 'Поменять левую и правую панели местами',
  'files.hidden': 'Показывать скрытые файлы',
  'files.refresh': 'Обновить обе файловые панели',
  'files.search': 'Найти файлы по имени в текущем каталоге',
  'title.sidebar': 'Показать или скрыть левую панель',
  'title.search': 'Поиск файлов',
  'title.network': 'Сетевые диски',
  'title.settings': 'Настройки приложения',
  'term.quick': 'Панель быстрых команд',
  'term.suggest': 'Показать подсказки команд',
  'term.reconnect': 'Переподключиться к серверу',
  'win.minimize': 'Свернуть окно',
  'win.maximize': 'Развернуть или восстановить окно',
  'win.close': 'Закрыть приложение'
};

const MOD_RE = /(?:Ctrl|Alt|Shift|Cmd|Meta|F\d{1,2}|Esc|Enter|Tab|Space|Delete|Insert|Home|End|Backspace)/i;

function titleParts(raw: string): { name: string; desc: string; hk: string } {
  let name = (raw || '').trim();
  let desc = '';
  let hk = '';
  const m = name.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (m && MOD_RE.test(m[2])) { name = m[1].trim(); hk = m[2].trim(); }
  if (name.includes(' — ')) {
    const i = name.indexOf(' — ');
    desc = name.slice(i + 3).trim();
    name = name.slice(0, i).trim();
  }
  return { name, desc, hk };
}

export function TooltipLayer({ settings }: { settings: any }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const titleElRef = useRef<HTMLElement | null>(null);
  const savedTitleRef = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const restoreTitle = () => {
    const el = titleElRef.current;
    if (el && savedTitleRef.current !== null) {
      try { el.setAttribute('title', savedTitleRef.current); } catch (_) {}
    }
    titleElRef.current = null;
    savedTitleRef.current = null;
  };

  useEffect(() => {
    let timer: any = null;
    let current: HTMLElement | null = null;

    const hide = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      current = null;
      restoreTitle();
      setTip((t) => (t ? null : t));
    };

    const buildTip = (el: HTMLElement): Tip | null => {
      const ds = el.dataset;
      const rawTitle = savedTitleRef.current ?? el.getAttribute('title') ?? '';
      const parsed = titleParts(rawTitle);
      const hkAttr = el.getAttribute('data-hotkey') || '';
      let name = (ds.tipName || '').trim() || el.getAttribute('aria-label') || parsed.name || (el.textContent || '').trim().slice(0, 40);
      let desc = (ds.tipDesc || '').trim() || parsed.desc || DESCRIPTIONS[hkAttr] || '';
      if (hkAttr === 'view.mode') {
        name = 'Режим вида';
        desc = DESCRIPTIONS[hkAttr];
      } else if (hkAttr === 'toolbar.ssh') {
        name = 'SSH';
        desc = DESCRIPTIONS[hkAttr];
      }
      if (!name) return null;
      let hkSpec = '';
      // Пользовательская горячая клавиша, назначенная через контекстное меню кнопки
      const keys = settingsRef.current?.keys || {};
      for (const [k, spec] of Object.entries(keys) as [string, string][]) {
        if (!k.startsWith('btn:') || !spec) continue;
        try {
          if (document.querySelector(k.slice(4)) === el) { hkSpec = String(spec); break; }
        } catch (_) {}
      }
      if (!hkSpec && hkAttr && HOTKEY_ACTION[hkAttr]) {
        const act = HOTKEY_ACTION[hkAttr];
        const cur = act ? currentKeys(keys)[act] : '';
        if (cur) hkSpec = cur;
      }
      if (!hkSpec) hkSpec = ds.tipHotkey || parsed.hk || '';
      const keyParts = hkSpec ? formatSpec(hkSpec).split('+').filter(Boolean).map((k) => (k === 'Escape' ? 'Esc' : k)) : [];
      const rect = el.getBoundingClientRect();
      return { name, desc: desc || undefined, keys: keyParts, rect };
    };

    const onOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const el = target && typeof target.closest === 'function'
        ? (target.closest('button, [data-tip-name]') as HTMLElement | null)
        : null;
      if (!el || el === current) return;
      if ((el as HTMLButtonElement).disabled) { hide(); return; }
      if (el.closest('.ui-tip')) return;
      // Не показываем подсказки для скрытых элементов
      if (el.getClientRects().length === 0) return;
      hide();
      current = el;
      if (el.hasAttribute('title')) {
        savedTitleRef.current = el.getAttribute('title') || '';
        el.removeAttribute('title');
        titleElRef.current = el;
      }
      timer = setTimeout(() => {
        if (current !== el || !el.isConnected) return;
        const built = buildTip(el);
        if (built) setTip(built);
      }, 180);
    };

    const onOut = (e: PointerEvent) => {
      if (!current) return;
      const rel = e.relatedTarget as Node | null;
      if (rel && current.contains(rel)) return;
      hide();
    };

    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    document.addEventListener('pointerdown', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);
    return () => {
      if (timer) clearTimeout(timer);
      restoreTitle();
      document.removeEventListener('pointerover', onOver, true);
      document.removeEventListener('pointerout', onOut, true);
      document.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
    };
  }, []);

  const [pos, setPos] = useState<{ left: number; top: number; placement: 'top' | 'bottom' } | null>(null);
  useLayoutEffect(() => {
    if (!tip || !tipRef.current) { setPos(null); return; }
    const box = tipRef.current.getBoundingClientRect();
    const gap = 8;
    let left = tip.rect.left + tip.rect.width / 2 - box.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - box.width - 8, left));
    let top = tip.rect.top - box.height - gap;
    let placement: 'top' | 'bottom' = 'top';
    if (top < 6) { top = tip.rect.bottom + gap; placement = 'bottom'; }
    setPos({ left, top, placement });
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={tipRef}
      className={'ui-tip' + (pos ? ' ' + pos.placement : '')}
      role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
    >
      <div className="ut-name">{tip.name}</div>
      {tip.desc && <div className="ut-desc">{tip.desc}</div>}
      {tip.keys.length > 0 && (
        <div className="ut-keys">
          {tip.keys.map((k, i) => <kbd key={k + i}>{k}</kbd>)}
        </div>
      )}
    </div>
  );
}
