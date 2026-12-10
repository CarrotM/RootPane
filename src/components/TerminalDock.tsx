import React from 'react';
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
  quickOpen = false,
  onToggleQuick,
  onCollapse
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
  quickOpen?: boolean;
  onToggleQuick?: () => void;
  onCollapse: () => void;
}) {
  const dragRef = React.useRef<{ startY: number; startH: number } | null>(null);
  const [pick, setPick] = React.useState(false);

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
            <div key={s.id} className={'dock-tab' + (s.id === activeId ? ' active' : '')} onClick={() => onActivate(s.id)} onAuxClick={(e) => { if (e.button === 1) onClose(s.id); }}>
              <span className={'dot' + (s.alive ? '' : ' dead')} />
              <span className="tl">{s.title}</span>
              <span className="x" onClick={(e) => { e.stopPropagation(); onClose(s.id); }}><Icon name="x" size={11} /></span>
            </div>
          ))}
        </div>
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
          <div key={s.id} className={'dock-term-pane' + (s.id === activeId ? ' active' : '')} style={{ display: s.id === activeId ? 'flex' : 'none', flex: 1, minWidth: 0, minHeight: 0 }}>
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
                templates={templates}
                quickOpen={quickOpen}
                onToggleQuick={onToggleQuick}
                onManageTemplates={() => onManageTemplates(s.connection as Connection)}
                onClose={() => onClose(s.id)}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
