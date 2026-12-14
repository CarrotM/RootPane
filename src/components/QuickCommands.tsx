import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../lib/icons';
import { ScopedTemplate } from './TemplatesMenu';

/**
 * Правая панель быстрых команд в терминале.
 * Шаблоны группируются по полю group; панель можно свернуть кнопкой в тулбаре.
 */
export function QuickCommands({
  templates,
  open,
  title = 'Быстрые команды',
  onPick,
  onEdit,
  onRunSudo,
  groupColors = {},
  width = 236,
  onResize,
  onManage,
  onHide
}: {
  templates: ScopedTemplate[];
  open: boolean;
  title?: string;
  onPick: (t: ScopedTemplate, send: boolean) => void;
  onEdit?: (t: ScopedTemplate) => void;
  onRunSudo?: (t: ScopedTemplate) => void;
  groupColors?: Record<string, string>;
  width?: number;
  onResize?: (w: number) => void;
  onManage?: () => void;
  onHide: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<{ x: number; y: number; t: ScopedTemplate } | null>(null);
  const [w, setW] = useState(width);
  useEffect(() => { setW(width); }, [width]);
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = w;
    const move = (ev: PointerEvent) => setW(Math.max(160, Math.min(520, startW + (startX - ev.clientX))));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setW((cur) => { onResize?.(cur); return cur; });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  const groups = useMemo(() => {
    const map = new Map<string, ScopedTemplate[]>();
    for (const t of templates) {
      const g = (t as any).group || 'Без группы';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(t);
    }
    return [...map.entries()];
  }, [templates]);

  if (!open) return null;

  return (
    <div className="quick-panel" style={{ width: w, flex: `0 0 ${w}px` }}>
      <div className="qp-resizer" onPointerDown={startResize} title="Потяните, чтобы изменить ширину" />
      <div className="qp-head">
        <Icon name="sparkles" size={13} />
        <b>{title}</b>
        <span className="cnt">{templates.length}</span>
        <span style={{ flex: 1 }} />
        {onManage && (
          <button className="icon-btn sm" title="Настроить шаблоны" onClick={onManage}><Icon name="settings" size={12} /></button>
        )}
        <button className="icon-btn sm" title="Скрыть панель" onClick={onHide}><Icon name="chevron-right" size={12} /></button>
      </div>
      <div className="qp-body">
        {groups.length === 0 && (
          <div className="qp-empty">
            Нет шаблонов. Добавьте их в настройках — они появятся здесь.
          </div>
        )}
        {groups.map(([group, list]) => {
          const isCollapsed = !!collapsed[group];
          return (
            <div className="qp-group" key={group}>
              <div className="qp-group-head" onClick={() => setCollapsed((prev) => ({ ...prev, [group]: !prev[group] }))}>
                <Icon name={isCollapsed ? 'chevron-right' : 'chevron-down'} size={10} />
                <span className="grp-dot" style={{ background: groupColors[group] || 'var(--muted-2)' }} />
                <span style={{ color: groupColors[group] || undefined }}>{group}</span>
                <span className="cnt">{list.length}</span>
              </div>
              {!isCollapsed && list.map((t) => (
                <div
                  className="qp-item"
                  key={t.id}
                  title={(t.command || '') + '\nКлик — ' + (t.autoSend !== false ? 'выполнить' : 'вставить')}
                  onClick={() => onPick(t, t.autoSend !== false)}
                  onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, t }); }}
                >
                  <Icon name={t.autoSend !== false ? 'play' : 'edit'} size={10} />
                  <span className="qp-name" style={groupColors[group] ? { color: groupColors[group] } : undefined}>{(t as any).emoji ? (t as any).emoji + ' ' : ''}{t.name || t.command}</span>
                  {t.hotkey && <span className="qp-key">{t.hotkey}</span>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {menu && (
        <div className="ctxmenu" style={{ position: 'fixed', left: Math.min(menu.x, window.innerWidth - 250), top: Math.min(menu.y, window.innerHeight - 190), zIndex: 320, minWidth: 220 }} onMouseDown={(e) => e.stopPropagation()}>
          <div className="ctx-label">{menu.t.name || menu.t.command}</div>
          <div className="ctx-item" onClick={() => { onPick(menu.t, false); setMenu(null); }}><Icon name="edit" size={13} />Вставить</div>
          <div className="ctx-item" onClick={() => { onPick(menu.t, true); setMenu(null); }}><Icon name="play" size={13} />Вставить и выполнить</div>
          {onEdit && <div className="ctx-item" onClick={() => { onEdit(menu.t); setMenu(null); }}><Icon name="settings" size={13} />Редактировать</div>}
          {onRunSudo && <div className="ctx-item" onClick={() => { onRunSudo(menu.t); setMenu(null); }}><Icon name="shieldkey" size={13} />Выполнить из-под sudo</div>}
        </div>
      )}
    </div>
  );
}
