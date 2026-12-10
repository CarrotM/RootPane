import React, { useMemo, useState } from 'react';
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
  onManage,
  onHide
}: {
  templates: ScopedTemplate[];
  open: boolean;
  title?: string;
  onPick: (t: ScopedTemplate, send: boolean) => void;
  onManage?: () => void;
  onHide: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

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
    <div className="quick-panel">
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
                <span>{group}</span>
                <span className="cnt">{list.length}</span>
              </div>
              {!isCollapsed && list.map((t) => (
                <div
                  className="qp-item"
                  key={t.id}
                  title={(t.command || '') + '\nКлик — ' + (t.autoSend !== false ? 'выполнить' : 'вставить')}
                  onClick={() => onPick(t, t.autoSend !== false)}
                >
                  <Icon name={t.autoSend !== false ? 'play' : 'edit'} size={10} />
                  <span className="qp-name">{t.name || t.command}</span>
                  {t.hotkey && <span className="qp-key">{t.hotkey}</span>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
