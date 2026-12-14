import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Entry, PaneState, Settings, SortKey, TabState } from '../types';
import { FileList } from './FileList';
import { Icon } from '../lib/icons';
import { fmtSize } from '../lib/format';
import { basename, crumbs, fromB64url, normalizePosix, parseUri, resolveRemote } from '../lib/uri';
import { computeView } from '../lib/view';
import { api } from '../api';

type CmdLog = { cmd: string; out: string; err: string; code: number; at: number };

export function Pane({
  pane,
  active,
  settings,
  onActivate,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onNavigate,
  onRefresh,
  onCursor,
  onSelect,
  onSelectAll,
  onOpenEntry,
  onContext,
  onSort,
  onFilter,
  onBookmark,
  onCommand,
  onEditEntry,
  onViewEntry,
  onTerminal,
  onTransfer,
  onExtract,
  onToggleSudo,
  paneId,
  onDuplicateTab,
  onCloseOtherTabs,
  onMoveTabToOther,
  onDropTab,
  onReconnectTab,
  onCloseAllTabs,
  onChooserPick
}: {
  pane: PaneState;
  active: boolean;
  settings: Settings;
  onActivate: () => void;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  onNavigate: (uri: string) => void;
  onRefresh: () => void;
  onCursor: (i: number, mods?: { shift: boolean; ctrl: boolean }) => void;
  onSelect: (i: number, mode: 'toggle' | 'range' | 'single') => void;
  onSelectAll: () => void;
  onOpenEntry: (e: Entry) => void;
  onContext: (e: React.MouseEvent, entry: Entry | null) => void;
  onSort: (k: SortKey) => void;
  onFilter: (v: string) => void;
  onBookmark: () => void;
  onCommand: () => void;
  onEditEntry: (e: Entry) => void;
  onViewEntry: (e: Entry) => void;
  onTerminal: () => void;
  onTransfer: (mode: 'upload' | 'download') => void;
  onExtract: () => void;
  onToggleSudo: (tab: TabState) => void;
  paneId: 'left' | 'right';
  onDuplicateTab: (id: string) => void;
  onCloseOtherTabs: (id: string) => void;
  onMoveTabToOther: (id: string) => void;
  onDropTab: (from: 'left' | 'right', tabId: string) => void;
  onReconnectTab?: (t: TabState) => void;
  onCloseAllTabs?: () => void;
  onChooserPick?: (pick: any) => void;
}) {
  const tab = pane.tabs.find((t) => t.id === pane.activeId) || pane.tabs[0];
  const [editingPath, setEditingPath] = useState(false);
  const [pathValue, setPathValue] = useState('');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdText, setCmdText] = useState('');
  const [spaceInfo, setSpaceInfo] = useState<any>(null);
  const [cmdLog, setCmdLog] = useState<CmdLog[]>([]);
  const [cmdBusy, setCmdBusy] = useState(false);
  const [cmdHist, setCmdHist] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [pathMenu, setPathMenu] = useState<{ x: number; y: number } | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const cmdRef = useRef<HTMLInputElement>(null);
  const outRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setEditingPath(false); setCmdOpen(false); setCmdLog([]); }, [tab.id]);
  useEffect(() => {
    if (!tabMenu) return;
    const close = () => setTabMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setTabMenu(null); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey); };
  }, [tabMenu]);
  useEffect(() => {
    if (!pathMenu) return;
    const close = () => setPathMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPathMenu(null); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey); };
  }, [pathMenu]);
  const menuTab = tabMenu ? pane.tabs.find((t) => t.id === tabMenu.id) : null;
  useEffect(() => {
    let alive = true;
    setSpaceInfo(null);
    if (!tab || tab.kind === 'arc') return;
    const uri = tab.uri;
    api.fs.space(uri).then((r: any) => { if (alive && r) setSpaceInfo(r); }).catch(() => {});
    return () => { alive = false; };
  }, [tab?.uri, tab?.kind]);
  useEffect(() => { if (cmdOpen) cmdRef.current?.focus(); }, [cmdOpen]);
  useEffect(() => { if (outRef.current) outRef.current.scrollTop = outRef.current.scrollHeight; }, [cmdLog]);

  const view = useMemo(() => computeView(tab, settings), [tab.entries, tab.filter, tab.sortBy, tab.sortDir, settings.ui.showHidden, settings.ui.dirsFirst]);

  const selectedSet = useMemo(() => new Set(tab.selected), [tab.selected]);
  const selectedEntries = view.filter((e) => selectedSet.has(e.uri));
  const selSize = selectedEntries.reduce((a, b) => a + (b.isDir ? 0 : b.size), 0);
  const isSftp = tab.kind === 'sftp';
  const isArc = tab.kind === 'arc';
  const isLocal = tab.kind === 'local';
  const cwd = isSftp ? parseUri(tab.uri).path : (isLocal ? tab.uri : '');

  const submitPath = (v: string) => {
    const val = (v || '').trim();
    if (!val) { setEditingPath(false); return; }
    if (isSftp) {
      onNavigate(`sftp://${tab.sessionId}${resolveRemote(cwd, val, tab.homePath)}`);
    } else if (isArc) {
      onNavigate(tab.uri);
    } else {
      let target = val;
      if (/^[a-zA-Z]:$/.test(target)) target += '\\';
      if (!/^[a-zA-Z]:[\\/]/.test(target) && !target.startsWith('\\\\')) {
        target = tab.uri.replace(/[\\/]+$/, '') + '\\' + target;
      }
      onNavigate(normalizeLocal(target));
    }
    setEditingPath(false);
  };

  const runCommand = async (raw?: string) => {
    const cmd = (raw != null ? raw : cmdText).trim();
    if (!cmd || (!isSftp && !isLocal)) return;
    setCmdText('');
    setHistIdx(-1);
    setCmdHist((h) => [cmd, ...h.filter((x) => x !== cmd)].slice(0, 200));
    const cdMatch = cmd.match(/^cd(?:\s+(.+))?$/);
    if (cdMatch) {
      if (isSftp) {
        const target = resolveRemote(cwd, cdMatch[1] || '~', tab.homePath);
        onNavigate(`sftp://${tab.sessionId}${target}`);
      } else {
        const arg = (cdMatch[1] || '').replace(/^["']|["']$/g, '').trim();
        let target = cwd;
        if (arg) {
          if (/^[a-zA-Z]:[\\/]/.test(arg) || arg.startsWith('\\\\')) target = arg;
          else if (arg === '..') target = cwd.replace(/[\\/][^\\/]+$/, '') || cwd;
          else if (arg === '~') target = (window as any).__rpHome || cwd;
          else target = cwd.replace(/[\\/]+$/, '') + '\\' + arg;
        }
        onNavigate(normalizeLocal(target));
      }
      setCmdLog((l) => [...l, { cmd, out: '', err: '', code: 0, at: Date.now() }]);
      return;
    }
    if (/^clear$/.test(cmd)) { setCmdLog([]); return; }
    setCmdBusy(true);
    setCmdLog((l) => [...l, { cmd, out: '…', err: '', code: -1, at: Date.now() }]);
    try {
      const r = isLocal
        ? await api.local.run({ cwd: tab.uri, command: cmd })
        : tab.sudo
          ? await api.ssh.sudoExec({ sessionId: tab.sessionId, command: cmd, cwd })
          : await api.ssh.exec({ sessionId: tab.sessionId, command: cmd, cwd });
      setCmdLog((l) => {
        const copy = [...l];
        copy[copy.length - 1] = { cmd, out: r.stdout || '', err: r.stderr || '', code: r.code ?? 0, at: Date.now() };
        return copy;
      });
      if (/\b(mkdir|touch|rm|mv|cp|chmod|chown|ln|unzip|tar|git|composer|npm|docker|systemctl|artisan)\b/.test(cmd)) onRefresh();
    } catch (e: any) {
      setCmdLog((l) => {
        const copy = [...l];
        copy[copy.length - 1] = { cmd, out: '', err: e.message || String(e), code: 1, at: Date.now() };
        return copy;
      });
    } finally {
      setCmdBusy(false);
    }
  };

  return (
    <>
      <div
        className={'pane' + (active ? '' : ' inactive')}
        onMouseDown={onActivate}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('text/rp-tab')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
        onDrop={(e) => {
          const id = e.dataTransfer.getData('text/rp-tab');
          const from = e.dataTransfer.getData('text/rp-pane') as 'left' | 'right';
          if (!id || !from) return;
          e.preventDefault();
          if (from !== paneId) onDropTab(from, id);
        }}
      >
        <div className="tabstrip">
          {pane.tabs.map((t) => (
            <div
              key={t.id}
              className={'tab' + (t.id === tab.id ? ' active' : '')}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/rp-tab', t.id);
                e.dataTransfer.setData('text/rp-pane', paneId);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onClick={() => onSelectTab(t.id)}
              onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setTabMenu({ x: e.clientX, y: e.clientY, id: t.id }); }}
              onAuxClick={(e) => { if (e.button === 1) onCloseTab(t.id); }}
              title={t.uri}
            >
              <span className="tab-kind"><Icon name={t.kind === 'sftp' ? 'server' : t.kind === 'arc' ? 'archive' : 'folder'} size={12} /></span>
              <span className="tab-label" style={{ color: (() => { const c = settings.connections.find((x) => x.id === t.connId); const g = c?.groupId ? settings.connectionGroups.find((x) => x.id === c.groupId) : null; return c?.color || g?.color || undefined; })() }}>{tabLabel(t)}</span>
              <span className="tab-close" onClick={(e) => { e.stopPropagation(); onCloseTab(t.id); }}><Icon name="x" size={11} /></span>
            </div>
          ))}
          <button className="tab-new" title="Новая вкладка (Ctrl+T)" onClick={onNewTab}><Icon name="plus" size={14} /></button>
        </div>

        <div className="pathbar" onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setPathMenu({ x: e.clientX, y: e.clientY }); }}>
          {tab.error && onReconnectTab && (
            <button className="btn sm danger" style={{ marginRight: 6 }} onClick={() => onReconnectTab(tab)}><Icon name="refresh" size={12} />Переподключиться</button>
          )}
          {editingPath ? (
            <input
              className="path-input"
              autoFocus
              value={pathValue}
              onChange={(e) => setPathValue(e.target.value)}
              onBlur={() => setEditingPath(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitPath(pathValue);
                if (e.key === 'Escape') setEditingPath(false);
              }}
            />
          ) : (
            <div className="path-crumbs" onDoubleClick={() => { setPathValue(isSftp ? cwd : tab.uri); setEditingPath(true); }}>
              {crumbs(tab.uri).map((c, i, arr) => (
                <React.Fragment key={c.uri + i}>
                  {i > 0 && <span className="crumb-sep"><Icon name="chevron-right" size={11} /></span>}
                  <div className={'crumb' + (i === arr.length - 1 ? ' last' : '')} onClick={() => onNavigate(c.uri)} title={c.uri}>
                    <span className="c-label">{c.label}</span>
                  </div>
                </React.Fragment>
              ))}
              {isSftp && <span className="badge accent" style={{ marginLeft: 'auto' }}>sftp</span>}
              {isArc && <span className="badge warn" style={{ marginLeft: 'auto' }}>архив</span>}
            </div>
          )}
          <div className="filterbox" title="Фильтр текущей папки">
            <Icon name="filter" size={13} />
            <input
              ref={filterRef}
              value={tab.filter}
              placeholder="Фильтр"
              onChange={(e) => onFilter(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { onFilter(''); (e.target as HTMLInputElement).blur(); } }}
            />
            {tab.filter && <button className="icon-btn sm" onClick={() => onFilter('')}><Icon name="x" size={11} /></button>}
          </div>
          <div className="pane-actions">
            {isSftp && (
              <button
                className={'icon-btn' + (tab.sudo ? ' active' : '')}
                title={tab.sudo ? 'sudo включён — клик, чтобы выключить' : 'Работать через sudo (root)'}
                onClick={() => onToggleSudo(tab)}
              >
                <Icon name={tab.sudo ? 'shieldkey' : 'lock'} size={15} />
              </button>
            )}
            <button className="icon-btn" title="Вверх (Backspace)" onClick={() => onNavigate('..')}><Icon name="arrow-up" size={15} /></button>
            <button className="icon-btn" title="Обновить (Ctrl+R)" onClick={onRefresh}><Icon name="refresh" size={15} /></button>
            <button className="icon-btn" title="Изменить путь (Ctrl+L)" onClick={() => { setPathValue(isSftp ? cwd : tab.uri); setEditingPath(true); }}><Icon name="edit" size={14} /></button>
          </div>
        </div>

        <FileList
          key={tab.id}
          entries={view}
          cursor={tab.cursor}
          selected={selectedSet}
          active={active}
          sortBy={tab.sortBy}
          sortDir={tab.sortDir}
          rowHeight={settings.ui.rowHeight}
          dateFormat={settings.ui.dateFormat || 'short'}
          showIcons={settings.ui.showIcons}
          loading={tab.loading}
          error={tab.error}
          emptyHint={isSftp ? 'Загрузите файлы кнопкой «Загрузить» или командой внизу.' : undefined}
          onSort={onSort}
          onCursor={onCursor}
          onOpen={onOpenEntry}
          onContext={onContext}
          onRowAction={(a, e) => (a === 'edit' ? onEditEntry(e) : onViewEntry(e))}
        />

        {(isSftp || isLocal) && (
          <div className="cmdbar">
            {cmdLog.length > 0 && (
              <div className="cmdbar-out" ref={outRef}>
                {cmdLog.map((l, i) => (
                  <div key={i}>
                    <div className="cmd-line">$ {l.cmd}</div>
                    {l.out && l.out !== '…' && <div>{l.out.replace(/\s+$/, '')}</div>}
                    {l.out === '…' && <div className="cmd-meta">выполняется…</div>}
                    {l.err && <div className="cmd-err">{l.err.replace(/\s+$/, '')}</div>}
                    {l.code > 0 && <div className="cmd-meta">код выхода: {l.code}</div>}
                  </div>
                ))}
              </div>
            )}
            <div className="cmdbar-row">
              <span className="prompt" style={tab.sudo ? { color: 'var(--warn)' } : undefined}>$</span>
              <input
                ref={cmdRef}
                value={cmdText}
                placeholder="Команда в текущем каталоге… cd /var/www, ls -la, git status"
                onChange={(e) => setCmdText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runCommand(); }
                  else if (e.key === 'ArrowUp' && cmdHist.length) {
                    e.preventDefault();
                    const ni = Math.min(cmdHist.length - 1, histIdx + 1);
                    setHistIdx(ni); setCmdText(cmdHist[ni]);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const ni = Math.max(-1, histIdx - 1);
                    setHistIdx(ni); setCmdText(ni === -1 ? '' : cmdHist[ni]);
                  }
                }}
              />
              {cmdBusy && <div className="spinner" />}
              <span className="hint">{cwd}</span>
              <button className="btn sm ghost" onClick={() => runCommand()} disabled={!cmdText.trim()} title="Выполнить">
                <Icon name="play" size={12} />Выполнить
              </button>
              {cmdLog.length > 0 && <button className="btn sm ghost" onClick={() => setCmdLog([])} title="Очистить вывод"><Icon name="trash" size={12} /></button>}
            </div>
          </div>
        )}

        <div className="pane-status">
          <span className="stat-strong">{tab.loading ? '…' : `${view.length} объектов`}</span>
          {tab.selected.length > 0 && <span>выбрано {tab.selected.length} · {fmtSize(selSize)}</span>}
          {isSftp && <span>{tab.connName}</span>}
          {tab.sudo && <span style={{ color: 'var(--warn)' }}>sudo</span>}
          <span className="grow" />
          {spaceInfo && (() => {
            const used = Math.max(0, spaceInfo.total - spaceInfo.free);
            const pct = spaceInfo.total ? Math.min(100, Math.max(1, Math.round((used / spaceInfo.total) * 100))) : 0;
            const danger = pct >= 92;
            return (
              <span className="space-wrap" title={`Раздел: ${spaceInfo.mount}
Использовано ${fmtSize(used)} из ${fmtSize(spaceInfo.total)}`}>
                <span className={'spacebar' + (danger ? ' danger' : '')}><span className="spacebar-fill" style={{ width: pct + '%' }} /></span>
                <span className="space-mount mono">{spaceInfo.mount}</span>
                <span className="space-free">{fmtSize(spaceInfo.free)} свободно</span>
              </span>
            );
          })()}
          {isArc && <span>только чтение</span>}
          {settings.ui.showHidden && <span>скрытые вкл.</span>}
          {isSftp && tab.homePath && <span>home: {tab.homePath}</span>}
        </div>
        {tab.kind === 'chooser' && (
          <div className="chooser-overlay">
            <div className="section-title">Новая вкладка</div>
            <div className="field-hint">Избранное</div>
            <div className="chooser-grid">
              {(settings.bookmarks || []).filter((b) => b.kind === 'sftp' || b.kind === 'local' || b.kind === 'group').map((b) => (
                <button className="btn sm" key={b.id} onClick={() => onChooserPick?.({ bookmark: b })}>
                  <span>{(b as any).emoji || '⭐'}</span><span className="grow" style={{ textAlign: 'left' }}>{b.name}</span>
                  <span className="sub">{b.kind === 'group' ? 'обе панели' : b.kind === 'sftp' ? 'SFTP' : 'локально'}</span>
                </button>
              ))}
              {!(settings.bookmarks || []).length && <div className="field-hint">Закладок пока нет</div>}
            </div>
            <div className="field-hint" style={{ marginTop: 12 }}>Подключения</div>
            <div className="chooser-grid">
              {settings.connections.map((c) => (
                <button className="btn sm" key={c.id} onClick={() => onChooserPick?.({ connection: c })}>
                  <Icon name="server" size={12} /><span className="grow" style={{ textAlign: 'left' }}>{c.name || c.host}</span>
                  <span className="sub">{c.user}@{c.host}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {pathMenu && (
        <div className="ctxmenu" style={{ left: Math.min(pathMenu.x, window.innerWidth - 240), top: Math.min(pathMenu.y, window.innerHeight - 120) }} onMouseDown={(e) => e.stopPropagation()}>
          <div className="ctx-item" onClick={() => { onBookmark(); setPathMenu(null); }}>
            <Icon name="star" size={13} />Добавить в избранное
          </div>
          <div className="ctx-item" onClick={() => { navigator.clipboard.writeText(tab.kind === 'sftp' ? parseUri(tab.uri).path : tab.uri).catch(() => {}); setPathMenu(null); }}>
            <Icon name="copy" size={13} />Копировать путь
          </div>
        </div>
      )}
      {tabMenu && menuTab && (
        <div
          className="ctxmenu"
          style={{ position: 'fixed', left: Math.min(tabMenu.x, window.innerWidth - 260), top: Math.min(tabMenu.y, window.innerHeight - 230), zIndex: 300, minWidth: 240 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="ctx-label">{tabLabel(menuTab)}</div>
          <div className="ctx-item" onClick={() => { onDuplicateTab(menuTab.id); setTabMenu(null); }}>
            <Icon name="copy" size={13} />Дублировать вкладку
          </div>
          <div className="ctx-item" onClick={() => { onMoveTabToOther(menuTab.id); setTabMenu(null); }}>
            <Icon name="move" size={13} />Переместить на другую панель
          </div>
          <div className="ctx-sep" />
          <div className="ctx-item" onClick={() => { navigator.clipboard.writeText(menuTab.kind === 'sftp' ? parseUri(menuTab.uri).path : menuTab.uri).catch(() => {}); setTabMenu(null); }}>
            <Icon name="copy" size={13} />Копировать путь
          </div>
          <div className="ctx-item" onClick={() => { onNewTab(); setTabMenu(null); }}>
            <Icon name="plus" size={13} />Новая вкладка
          </div>
          <div className="ctx-sep" />
          <div className="ctx-item" onClick={() => { onCloseOtherTabs(menuTab.id); setTabMenu(null); }} style={pane.tabs.length < 2 ? { opacity: 0.45, pointerEvents: 'none' } : undefined}>
            <Icon name="check" size={13} />Закрыть другие вкладки
          </div>
          <div className="ctx-item" onClick={() => { onCloseTab(menuTab.id); setTabMenu(null); }}>
            <Icon name="x" size={13} />Закрыть вкладку
          </div>
          <div className="ctx-item" onClick={() => { onCloseAllTabs?.(); setTabMenu(null); }}>
            <Icon name="x" size={13} />Закрыть все вкладки
          </div>
        </div>
      )}
    </>
  );
}

function tabLabel(t: TabState): string {
  if (t.kind === 'sftp') return `${t.connName || 'sftp'}: ${basename(t.uri) || '/'}`;
  if (t.kind === 'arc') {
    try {
      const m = t.uri.match(/^arc:\/\/([^!]+)!/);
      const file = m ? fromB64url(m[1]).split(/[\/]/).pop() : 'архив';
      const inner = basename(t.uri);
      if (!inner || inner === 'архив') return String(file);
      return `${file}: ${inner}`;
    } catch (_) { return 'архив'; }
  }
  return basename(t.uri) || '/';
}

function normalizeLocal(p: string): string {
  const sep = '\\';
  const m = p.match(/^([a-zA-Z]:)(.*)$/);
  if (m) {
    const parts = m[2].split(/[\\/]/).filter(Boolean);
    const out: string[] = [];
    for (const part of parts) {
      if (part === '.') continue;
      if (part === '..') { out.pop(); continue; }
      out.push(part);
    }
    return m[1] + sep + out.join(sep);
  }
  return p;
}
