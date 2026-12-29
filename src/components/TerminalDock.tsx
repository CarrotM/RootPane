import React, { useEffect, useState } from 'react';
import { Icon } from '../lib/icons';
import { Connection, Settings } from '../types';
import { SshTerminal } from './Terminal';
import { LocalTerminal } from './LocalTerminal';
import { ScopedTemplate } from './TemplatesMenu';

export type TerminalSession = {
  id: string;
  connId: string;
  title: string;
  connection?: Connection;
  homePath?: string;
  cwd?: string;
  alive: boolean;
  kind?: 'ssh' | 'local';
  shellName?: string;
  flavor?: 'powershell' | 'posix';
};

export function TerminalDock({
  sessions,
  activeId,
  onActivate,
  onClose,
  onNew,
  onNewLocal,
  height,
  onResize,
  settings,
  theme,
  templates,
  shellName = 'Терминал',
  globalTemplates = [],
  localTemplates = [],
  onManageTemplates,
  onManageLocalTemplates,
  onOpenInFiles,
  onCwd,
  onEditTemplate,
  groupColors = {},
  quickWidth,
  onQuickResize,
  quickOpen = false,
  onToggleQuick,
  onCollapse,
  onDuplicate,
  onReconnect
}: {
  sessions: TerminalSession[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onNew: (c: Connection) => void;
  onNewLocal: () => void;
  height: number;
  onResize: (h: number) => void;
  settings: Settings;
  theme: 'dark' | 'light';
  templates: ScopedTemplate[];
  shellName?: string;
  globalTemplates?: ScopedTemplate[];
  localTemplates?: ScopedTemplate[];
  onManageTemplates: (c: Connection) => void;
  onManageLocalTemplates?: () => void;
  onOpenInFiles?: (s: TerminalSession) => void;
  onCwd?: (id: string, p: string) => void;
  onEditTemplate?: (t: ScopedTemplate) => void;
  groupColors?: Record<string, string>;
  quickWidth?: number;
  onQuickResize?: (w: number) => void;
  quickOpen?: boolean;
  onToggleQuick?: () => void;
  onCollapse: () => void;
  onDuplicate?: (s: TerminalSession) => void;
  onReconnect?: (s: TerminalSession) => void;
}) {
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  useEffect(() => { if (!tabMenu) return; const close = () => setTabMenu(null); const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setTabMenu(null); }; window.addEventListener('mousedown', close); window.addEventListener('keydown', key); return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', key); }; }, [tabMenu]);
  const dragRef = React.useRef<{ startY: number; startH: number } | null>(null);
  const [pick, setPick] = React.useState(false);
  const [termMenu, setTermMenu] = React.useState<{ x: number; y: number; id: string } | null>(null);

  React.useEffect(() => {
    if (!termMenu) return;
    const close = () => setTermMenu(null);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setTermMenu(null); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', key); };
  }, [termMenu]);

  const menuSession = termMenu ? sessions.find((x) => x.id === termMenu.id) : null;
  const termAction = (action: string) => {
    if (!termMenu) return;
    window.dispatchEvent(new CustomEvent('rp-term-action', { detail: { id: termMenu.id, action } }));
    setTermMenu(null);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    dragRef.current = { startY: e.clientY, startH: height };
    const move = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const h = Math.max(140, Math.min(window.innerHeight - 260, dragRef.current.startH - (ev.clientY - dragRef.current.startY)));
      onResize(h);
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="dock" style={{ height }}>
      <div className="dock-resize" onPointerDown={onPointerDown} />
      <div className="dock-head">
        <div className="dock-tabs">
          {sessions.map((s) => (
            <div key={s.id} className={'dock-tab' + (s.id === activeId ? ' active' : '')} onClick={() => onActivate(s.id)} onAuxClick={(e) => { if (e.button === 1) onClose(s.id); }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setTabMenu({ x: e.clientX, y: e.clientY, id: s.id }); }}>
              <span className={'dot' + (s.alive ? '' : ' dead')} />
              <span className="tl" style={{ color: s.connection?.color || undefined }}>{s.title}</span>
              <span className="x" onClick={(e) => { e.stopPropagation(); onClose(s.id); }}><Icon name="x" size={11} /></span>
            </div>
          ))}
        </div>
        {tabMenu && (() => {
          const s = sessions.find((x) => x.id === tabMenu.id);
          if (!s) return null;
          return (
            <div className="ctxmenu" style={{ left: Math.min(tabMenu.x, window.innerWidth - 220), top: Math.min(tabMenu.y, window.innerHeight - 120) }} onMouseDown={(e) => e.stopPropagation()}>
              <div className="ctx-item" onClick={() => { onDuplicate?.(s); setTabMenu(null); }}><Icon name="copy" size={13} />Дублировать</div>
              <div className="ctx-item" onClick={() => { navigator.clipboard.writeText(s.cwd || s.title).catch(() => {}); setTabMenu(null); }}><Icon name="copy" size={13} />Копировать путь</div>
              <div className="ctx-item" onClick={() => { onClose(s.id); setTabMenu(null); }}><Icon name="x" size={13} />Закрыть</div>
            </div>
          );
        })()}
        <div style={{ position: 'relative' }}>
          <button className="icon-btn sm" title="Новый терминал" onClick={() => setPick(!pick)}><Icon name="plus" size={13} /></button>
          {pick && (
            <div className="ctxmenu" style={{ position: 'absolute', right: 0, top: 28, minWidth: 240, zIndex: 60 }} onMouseLeave={() => setPick(false)}>
              <div className="ctx-label">Новая SSH-сессия</div>
              {settings.connections.map((c) => (
                <div key={c.id} className="ctx-item" onClick={() => { setPick(false); onNew(c); }}>
                  <Icon name="server" size={13} />
                  <span>{c.name || c.host}</span>
                  <span className="k">{c.user}@{c.host}</span>
                </div>
              ))}
              <div className="ctx-sep" />
              <div className="ctx-item" onClick={() => { setPick(false); onNewLocal(); }}>
                <Icon name="terminal" size={13} />{shellName} (локально)
              </div>
              <div className="ctx-item" onClick={() => { setPick(false); onNew(null as any); }}>
                <Icon name="plus" size={13} />Новый профиль SSH…
              </div>
            </div>
          )}
        </div>
        <button className="icon-btn sm" title="Свернуть панель (Ctrl+O)" onClick={onCollapse}><Icon name="chevron-down" size={14} /></button>
      </div>
      <div className="dock-body">
        {sessions.length === 0 && (
          <div className="term-empty">
            <Icon name="terminal" size={34} style={{ opacity: 0.25 }} />
            <div className="ttl">SSH-терминал</div>
            <div className="sub">Выберите подключение или добавьте профиль с ключом из ~/.ssh/config</div>
            <div className="conn-pick">
              <button className="conn-card" onClick={() => onNewLocal()}>
                <Icon name="terminal" size={16} />
                <span><span className="cc-name">{shellName} (локально)</span><div className="cc-host">системный шелл</div></span>
              </button>
              {settings.connections.map((c) => (
                <button key={c.id} className="conn-card" onClick={() => onNew(c)}>
                  <span style={{ color: c.color || 'var(--accent)' }}><Icon name="server" size={16} /></span>
                  <span>
                    <span className="cc-name">{c.name || c.host}</span>
                    <div className="cc-host">{c.user}@{c.host}:{c.port}</div>
                  </span>
                </button>
              ))}
              {settings.connections.length === 0 && (
                <button className="conn-card" onClick={() => onNew(null as any)}>
                  <Icon name="plus" size={16} />
                  <span><span className="cc-name">Добавить профиль</span><div className="cc-host">SSH / SFTP</div></span>
                </button>
              )}
            </div>
          </div>
        )}
        {sessions.map((s) => (
          <div
            key={s.id}
            className={'dock-term-pane' + (s.id === activeId ? ' active' : '')}
            style={{ display: s.id === activeId ? 'flex' : 'none', flex: 1, minWidth: 0, minHeight: 0 }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setTermMenu({ x: e.clientX, y: e.clientY, id: s.id }); }}
          >
            {s.kind === 'local' ? (
              <LocalTerminal
                sessionId={s.id}
                initialCwd={s.cwd}
                shellName={s.shellName}
                flavor={s.flavor}
                templates={localTemplates}
                quickOpen={quickOpen}
                onToggleQuick={onToggleQuick}
                onManageTemplates={onManageLocalTemplates}
                onCwd={(p) => onCwd?.(s.id, p)}
                onEditTemplate={onEditTemplate}
                groupColors={groupColors}
                quickWidth={quickWidth}
                onQuickResize={onQuickResize}
                theme={theme}
                fontSize={settings.terminal.fontSize}
                fontFamily={settings.terminal.fontFamily}
                cursorBlink={settings.terminal.cursorBlink}
                onClose={() => onClose(s.id)}
              />
            ) : (
              <SshTerminal
                sessionId={s.id}
                connection={s.connection as Connection}
                title={s.title}
                theme={theme}
                fontSize={settings.terminal.fontSize}
                fontFamily={settings.terminal.fontFamily}
                cursorBlink={settings.terminal.cursorBlink}
                homePath={s.homePath}
                initialCwd={s.cwd}
                templates={templates}
                quickOpen={quickOpen}
                onToggleQuick={onToggleQuick}
                onManageTemplates={() => onManageTemplates(s.connection as Connection)}
                onCwd={(p) => onCwd?.(s.id, p)}
                onEditTemplate={onEditTemplate}
                groupColors={groupColors}
                quickWidth={quickWidth}
                onQuickResize={onQuickResize}
                onClose={() => onClose(s.id)} onReconnect={() => onReconnect?.(s)}
              />
            )}
          </div>
        ))}
      </div>
      {termMenu && menuSession && (
        <div
          className="ctxmenu"
          style={{ position: 'fixed', left: Math.min(termMenu.x, window.innerWidth - 280), top: Math.min(termMenu.y, window.innerHeight - 300), zIndex: 300, minWidth: 250 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="ctx-label">{menuSession.kind === 'local' ? 'Локальный терминал' : `${menuSession.connection?.user || ''}@${menuSession.connection?.host || ''}`}</div>
          <div className="ctx-item" onClick={() => { setTermMenu(null); onOpenInFiles?.(menuSession); }}>
            <Icon name="folder" size={13} />Открыть в файловом менеджере
          </div>
          {((menuSession.kind === 'local' && menuSession.flavor === 'posix') || menuSession.kind !== 'local') && (
            <div className="ctx-item" onClick={() => termAction('root')}><Icon name="shieldkey" size={13} />Переключиться на root (sudo su)</div>
          )}
          <div className="ctx-sep" />
          <div className="ctx-item" onClick={() => termAction('copy')}><Icon name="copy" size={13} />Копировать<span className="k">Ctrl+C</span></div>
          <div className="ctx-item" onClick={() => termAction('paste')}><Icon name="edit" size={13} />Вставить<span className="k">Ctrl+V</span></div>
          <div className="ctx-item" onClick={() => termAction('selectAll')}><Icon name="check" size={13} />Выделить всё</div>
          <div className="ctx-item" onClick={() => termAction('clear')}><Icon name="trash" size={13} />Очистить<span className="k">Ctrl+K</span></div>
          <div className="ctx-sep" />
          <div className="ctx-item" onClick={() => { setTermMenu(null); onNewLocal(); }}>
            <Icon name="plus" size={13} />Новая локальная вкладка
          </div>
          <div className="ctx-item" onClick={() => { setTermMenu(null); onClose(menuSession.id); }}>
            <Icon name="x" size={13} />Закрыть вкладку
          </div>
        </div>
      )}
    </div>
  );
}
