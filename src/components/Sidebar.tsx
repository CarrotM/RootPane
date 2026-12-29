import React, { useState } from 'react';
import { Icon } from '../lib/icons';
import { Bookmark, Connection, ConnectionFavorite, Settings } from '../types';
import { fmtSize } from '../lib/format';

type Session = { id: string; label: string; host: string };

export function Sidebar({
  settings,
  drives,
  sessions,
  activeUri,
  syncthing,
  onOpenUri,
  onOpenBookmark,
  onEditBookmark,
  onRemoveBookmark,
  onAddBookmark,
  onOpenConnection,
  onOpenTerminal,
  onOpenFavoriteFiles,
  onOpenFavoriteTerminal,
  onAddFavorite,
  onRemoveFavorite,
  onEditConnection,
  onNewConnection,
  onCloseSession,
  onReconnectDrive,
  onUnmap,
  onMapDialog,
  onRefreshDrives,
  onOpenConfig,
  onReorderBookmarks,
  onCreateGroup,
  onCreateSubgroup,
  onMoveBookmarkToGroup,
  onToggleGroup,
  onToggleSessions,
  onDeleteGroup,
  onEditGroup,
  onReorderConnections,
  onReorderGroups,
  collapsedSections = [],
  onToggleSection,
  allowNetDrive = true,
  width,
  onResize
}: {
  settings: Settings;
  drives: any[];
  sessions: Session[];
  activeUri: string;
  syncthing: { enabled: boolean; data?: any; error?: string };
  onOpenUri: (uri: string) => void;
  onOpenBookmark: (b: Bookmark) => void;
  onEditBookmark: (b: Bookmark) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: () => void;
  onOpenConnection: (c: Connection) => void;
  onOpenTerminal: (c: Connection) => void;
  onOpenFavoriteFiles: (c: Connection, f: ConnectionFavorite) => void;
  onOpenFavoriteTerminal: (c: Connection, f: ConnectionFavorite) => void;
  onAddFavorite: (c: Connection) => void;
  onRemoveFavorite: (c: Connection, f: ConnectionFavorite) => void;
  onEditConnection: (c: Connection) => void;
  onNewConnection: () => void;
  onCloseSession: (id: string) => void;
  onReconnectDrive: (d: any) => void;
  onUnmap: (letter: string) => void;
  onMapDialog: () => void;
  onRefreshDrives: () => void;
  onOpenConfig: () => void;
  onReorderBookmarks: (ids: string[]) => void;
  onCreateGroup: (scope: 'bm' | 'conn') => void;
  onCreateSubgroup: (parentId: string, scope: 'bm' | 'conn') => void;
  onMoveBookmarkToGroup: (bookmarkId: string, groupId: string) => void;
  onToggleGroup: (id: string, scope: 'bm' | 'conn') => void;
  onToggleSessions: () => void;
  onDeleteGroup: (id: string, scope: 'bm' | 'conn') => void;
  onEditGroup: (g: { id: string; name: string; color?: string; parentId?: string }, scope: 'bm' | 'conn') => void;
  onReorderConnections: (ids: string[]) => void;
  onReorderGroups: (ids: string[], scope: 'bm' | 'conn') => void;
  collapsedSections?: string[];
  onToggleSection?: (id: string) => void;
  allowNetDrive?: boolean;
  width?: number;
  onResize?: (w: number) => void;
}) {
  const sessionsCollapsed = !!(settings.ui as any).sessionsCollapsed;
  const sections = new Set<string>(collapsedSections || []);
  const sec = (id: string) => sections.has(id);
  const [sideTab, setSideTab] = useState<'fav' | 'places'>('fav');
  const [netOpen, setNetOpen] = useState(true);
  const [favCollapsed, setFavCollapsed] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('rp.favCollapsed') || '{}') || {}; } catch (_) { return {}; }
  });
  const toggleFavGroup = (id: string) => setFavCollapsed((prev) => {
    const next = { ...prev, [id]: !prev[id] };
    try { localStorage.setItem('rp.favCollapsed', JSON.stringify(next)); } catch (_) {}
    return next;
  });
  const [syncOpen, setSyncOpen] = useState(true);
  const places = (settings as any).__places || [];
  const netDrives = drives.filter((d) => d.unc);
  const groupsFor = (scope: 'bm' | 'conn'): { id: string; name: string; color?: string; parentId?: string }[] =>
    (scope === 'bm' ? (settings as any).bookmarkGroups : (settings as any).connectionGroups) || [];
  const groupSections = (list: any[], renderOne: (x: any, i: number, groupColor?: string) => React.ReactNode, scope: 'bm' | 'conn' = 'conn') => {
    const out: React.ReactNode[] = [];
    const groups = groupsFor(scope);
    const ids = new Set(groups.map((g) => g.id));
    const ui: any = settings.ui as any;
    const stored = scope === 'bm' ? (ui.collapsedBookmarkGroups ?? ui.collapsedGroups) : (ui.collapsedConnGroups ?? ui.collapsedGroups);
    const collapsed = new Set<string>(stored || []);

    list.filter((x) => !x.groupId || !ids.has(x.groupId)).forEach((x, i) => out.push(renderOne(x, i, '')));

    const renderGroup = (g: { id: string; name: string; color?: string }, depth: number): React.ReactNode => {
      const items = list.filter((x) => x.groupId === g.id);
      const kids = groups.filter((x) => (x.parentId || '') === g.id);
      const isCollapsed = collapsed.has(g.id);
      return (
        <div
          className={'side-group' + (isCollapsed ? ' collapsed' : '') + (depth ? ' depth-' + Math.min(depth, 6) : '')}
          key={'grp-' + g.id}
          style={{ marginLeft: depth ? depth * 14 : 0 }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('text/rp-group') || e.dataTransfer.types.includes('text/rp-bookmark')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }
          }}
          onDrop={(e) => {
            const bm = e.dataTransfer.getData('text/rp-bookmark');
            if (bm) {
              e.preventDefault();
              onMoveBookmarkToGroup(bm, g.id);
              return;
            }
            const from = e.dataTransfer.getData('text/rp-group');
            if (!from || from === g.id) return;
            e.preventDefault();
            const order = groups.map((x) => x.id).filter((id) => id !== from);
            const at = order.indexOf(g.id);
            order.splice(at < 0 ? order.length : at, 0, from);
            onReorderGroups(order, scope);
          }}
        >
          <div
            className="side-group-head"
            draggable
            onDragStart={(e) => { e.dataTransfer.setData('text/rp-group', g.id); e.dataTransfer.effectAllowed = 'move'; }}
            onClick={() => onToggleGroup(g.id, scope)}
            title={isCollapsed ? 'Развернуть группу' : 'Свернуть группу'}
          >
            <Icon name={isCollapsed ? 'chevron-right' : 'chevron-down'} size={11} />
            {(g as any).emoji ? <span className="grp-emoji">{(g as any).emoji}</span> : <span className="grp-dot" style={{ background: g.color || 'var(--muted-2)' }} />}
            <span className="grp-name" style={{ color: g.color || undefined }}>{g.name}</span>
            <span className="cnt">{items.length}</span>
            <span className="grp-acts side-toolbar">
              <button
                className="icon-btn sm grp-edit"
                title="Создать подгруппу"
                onClick={(e) => { e.stopPropagation(); onCreateSubgroup(g.id, scope); }}
              >
                <Icon name="plus" size={11} />
              </button>
              <button
                className="icon-btn sm grp-edit"
                title="Изменить группу (название, цвет, родитель)"
                onClick={(e) => { e.stopPropagation(); onEditGroup(g, scope); }}
              >
                <Icon name="edit" size={11} />
              </button>
              <button
                className="icon-btn sm grp-del"
                title="Удалить группу (элементы останутся, но без группы)"
                onClick={(e) => { e.stopPropagation(); onDeleteGroup(g.id, scope); }}
              >
                <Icon name="x" size={11} />
              </button>
            </span>
          </div>
          {!isCollapsed && items.map((x, i) => renderOne(x, i, g.color))}
          {!isCollapsed && kids.map((kid) => renderGroup(kid, depth + 1))}
        </div>
      );
    };

    groups.filter((g) => !g.parentId || !ids.has(g.parentId)).forEach((g) => out.push(renderGroup(g, 0)));
    return out;
  };
  const bookmarks = settings.bookmarks || [];

  const st = syncthing.data;

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width || 236;
    const move = (ev: PointerEvent) => {
      const w = Math.max(140, Math.min(520, startW + ev.clientX - startX));
      onResize?.(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <aside className="sidebar" style={width ? { width, flex: `0 0 ${width}px` } : undefined}>
      <div className="sidebar-resizer" onPointerDown={startResize} title="Потяните, чтобы изменить ширину" />
      <div className="sidebar-scroll">
        <div className="side-tabs">
          <button className={sideTab === 'fav' ? 'active' : ''} onClick={() => setSideTab('fav')} title="Избранное"><Icon name="star" size={12} /><span className="tab-lbl">Избранное</span></button>
          <button className={sideTab === 'places' ? 'active' : ''} onClick={() => setSideTab('places')} title="Места"><Icon name="home" size={12} /><span className="tab-lbl">Места</span></button>
        </div>
        {sideTab === 'places' && <div className="side-section">
          <div className="side-title"><span>Места</span></div>
          {places.map((p: any) => (
            <div key={p.uri} className={'side-item' + (activeUri === p.uri ? ' active' : '')} onClick={() => onOpenUri(p.uri)}>
              <span className="ico"><Icon name={p.icon} size={15} /></span>
              <span className="lbl">{p.name}</span>
            </div>
          ))}
        </div>}

        {sideTab === 'fav' && <div className="side-section">
          <div className="side-title">
            <span>Избранное</span>
            <span className="side-toolbar">
              <button className="icon-btn sm" title="Новая группа избранного" onClick={() => onCreateGroup('bm')}><Icon name="group" size={13} /></button>
              <button className="icon-btn sm" title="Добавить текущую папку в избранное (Ctrl+D)" onClick={onAddBookmark}><Icon name="plus" size={13} /></button>
            </span>
          </div>
          {bookmarks.length === 0 && <div className="side-empty">Добавьте текущую папку в избранное кнопкой «+».</div>}
          {groupSections(bookmarks, (b, _i, groupColor) => (
            <div
              key={b.id}
              className={'side-item' + (activeUri === b.uri ? ' active' : '')}
              draggable
              onDragStart={(e) => { e.dataTransfer.setData('text/rp-bookmark', b.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { if (e.dataTransfer.types.includes('text/rp-bookmark')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
              onDrop={(e) => {
                const from = e.dataTransfer.getData('text/rp-bookmark');
                if (!from || from === b.id) return;
                e.preventDefault();
                const ids = bookmarks.map((x) => x.id).filter((id) => id !== from);
                const at = ids.indexOf(b.id);
                ids.splice(at < 0 ? ids.length : at, 0, from);
                onReorderBookmarks(ids);
              }}
              onClick={() => onOpenBookmark(b)}
              title={b.kind === 'group' ? 'Группа: открывает обе панели' : (b.uri || '')}
            >
              <span className="ico" style={(b.color || groupColor) ? { color: b.color || groupColor } : undefined}><Icon name={b.kind === 'group' ? 'group' : b.kind === 'sftp' ? 'ssh' : 'star'} size={14} /></span>
              <span className="lbl" style={(b.color || groupColor) ? { color: b.color || groupColor } : undefined}>{(b as any).emoji ? (b as any).emoji + ' ' : ''}{b.name}</span>
              {b.kind === 'group' && <span className="badge">2</span>}
              <span className="side-toolbar">
                <button className="icon-btn sm" title="Переименовать" onClick={(e) => { e.stopPropagation(); onEditBookmark(b); }}><Icon name="edit" size={11} /></button>
                <button className="icon-btn sm" title="Удалить закладку" onClick={(e) => { e.stopPropagation(); onRemoveBookmark(b.id); }}><Icon name="x" size={12} /></button>
              </span>
            </div>
          ), 'bm')}
        </div>}

        <div className="side-section">
          <div className="side-title">
            <span>SSH / SFTP</span>
            <span className="side-toolbar">
              <button className="icon-btn sm" title={sec('ssh') ? 'Развернуть SSH/SFTP' : 'Свернуть SSH/SFTP'} onClick={() => onToggleSection?.('ssh')}>
                <Icon name={sec('ssh') ? 'chevron-right' : 'chevron-down'} size={12} />
              </button>
              <button className="icon-btn sm" title="Новая группа SSH/SFTP" onClick={() => onCreateGroup('conn')}><Icon name="group" size={13} /></button>
              <button className="icon-btn sm" title="Новый профиль подключения" onClick={onNewConnection}><Icon name="plus" size={13} /></button>
            </span>
          </div>
          {!sec('ssh') && <>
          {settings.connections.length === 0 && <div className="side-empty">Добавьте профиль или импортируйте из ~/.ssh/config в настройках.</div>}
          {groupSections(settings.connections, (c, _i, groupColor) => {
            const favs = c.favorites || [];
            const connColor = c.color || groupColor || '';
            const isCollapsed = !!favCollapsed[c.id];
            return (
            <div key={c.id} className="side-conn-block">
              <div
                className="side-item side-conn-row"
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/rp-conn', c.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { if (e.dataTransfer.types.includes('text/rp-conn')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
                onDrop={(e) => {
                  const from = e.dataTransfer.getData('text/rp-conn');
                  if (!from || from === c.id) return;
                  e.preventDefault();
                  const ids = settings.connections.map((x) => x.id).filter((id) => id !== from);
                  const at = ids.indexOf(c.id);
                  ids.splice(at < 0 ? ids.length : at, 0, from);
                  onReorderConnections(ids);
                }}
                onClick={() => onOpenConnection(c)}
                data-tip-name={c.name || c.host}
                data-tip-desc={`${c.user}@${c.host}:${c.port}`}
                title={`${c.user}@${c.host}:${c.port} — перетащите, чтобы изменить порядок`}
              >
                {favs.length > 0 ? (
                  <button
                    className="fav-caret"
                    title={isCollapsed ? 'Показать избранные пути' : 'Скрыть избранные пути'}
                    onClick={(e) => { e.stopPropagation(); toggleFavGroup(c.id); }}
                  ><Icon name={isCollapsed ? 'chevron-right' : 'chevron-down'} size={11} /></button>
                ) : <span className="fav-caret-space" />}
                <span className="ico" style={(c.color || groupColor) ? { color: c.color || groupColor } : undefined}><Icon name="server" size={15} /></span>
                <span className="lbl" style={(c.color || groupColor) ? { color: c.color || groupColor } : undefined}>{c.name || c.host}</span>
                <span className="side-toolbar">
                  <button className="icon-btn sm" title="Добавить избранный путь" onClick={(e) => { e.stopPropagation(); onAddFavorite(c); }}><Icon name="star" size={12} /></button>
                  <button className="icon-btn sm" title="Открыть терминал" onClick={(e) => { e.stopPropagation(); onOpenTerminal(c); }}><Icon name="terminal" size={13} /></button>
                  <button className="icon-btn sm" title="Изменить профиль" onClick={(e) => { e.stopPropagation(); onEditConnection(c); }}><Icon name="settings" size={13} /></button>
                </span>
              </div>
              {favs.length > 0 && !isCollapsed && (
                <div className="side-fav-list" style={connColor ? { color: connColor, borderColor: `color-mix(in srgb, ${connColor} 26%, transparent)` } : undefined}>
                  {favs.map((f) => (
                    <div
                      key={f.id}
                      className="side-item side-fav"
                      onClick={() => onOpenFavoriteFiles(c, f)}
                      data-tip-name={f.name}
                      data-tip-desc={`${c.name || c.host}: ${f.path} — файловый менеджер`}
                      title={f.path}
                    >
                      <span className="ico fav-ico"><Icon name="folder-open" size={13} /></span>
                      <span className="lbl">{f.name}</span>
                      <span className="side-toolbar">
                        <button className="icon-btn sm" title="Открыть в файловом менеджере" onClick={(e) => { e.stopPropagation(); onOpenFavoriteFiles(c, f); }}><Icon name="folder-open" size={12} /></button>
                        <button className="icon-btn sm" title="Открыть терминал в этом каталоге" onClick={(e) => { e.stopPropagation(); onOpenFavoriteTerminal(c, f); }}><Icon name="terminal" size={12} /></button>
                        <button className="icon-btn sm danger" title="Удалить из избранного подключения" onClick={(e) => { e.stopPropagation(); onRemoveFavorite(c, f); }}><Icon name="x" size={12} /></button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            );
          })}
          </>}
        </div>

        {sessions.length > 0 && (
          <div className="side-section">
            <div className="side-title">
              <span>Активные SFTP</span>
              <span className="cnt">{sessions.length}</span>
              <span className="side-toolbar">
                <button className="icon-btn sm" title={sessionsCollapsed ? 'Развернуть' : 'Свернуть'} onClick={onToggleSessions}>
                  <Icon name={sessionsCollapsed ? 'chevron-right' : 'chevron-down'} size={12} />
                </button>
              </span>
            </div>
            {!sessionsCollapsed && sessions.map((s) => (
              <div key={s.id} className="side-item" onClick={() => onOpenUri(`sftp://${s.id}/`)} title={s.host}>
                <span className="ico" style={{ color: 'var(--ok)' }}><Icon name="plug" size={14} /></span>
                <span className="lbl">{s.label}</span>
                <span className="side-toolbar">
                  <button className="icon-btn sm" title="Отключиться" onClick={(e) => { e.stopPropagation(); onCloseSession(s.id); }}><Icon name="x" size={12} /></button>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="side-section">
          <div className="side-title">
            <span>Диски</span>
            <span className="side-toolbar">
              <button className="icon-btn sm" title={sec('disks') ? 'Развернуть диски' : 'Свернуть диски'} onClick={() => onToggleSection?.('disks')}>
                <Icon name={sec('disks') ? 'chevron-right' : 'chevron-down'} size={12} />
              </button>
              <button className="icon-btn sm" title="Обновить" onClick={onRefreshDrives}><Icon name="refresh" size={12} /></button>
            </span>
          </div>
          {!sec('disks') && drives.filter((d) => !d.unc).map((d) => {
            const uri = d.path;
            const pct = d.total ? Math.max(2, Math.round(((d.total - d.free) / d.total) * 100)) : 0;
            return (
              <div key={uri} className={'side-item' + (activeUri === uri ? ' active' : '')} onClick={() => onOpenUri(uri)} title={`${d.label || 'Диск'} ${d.letter}: — свободно ${fmtSize(d.free)} из ${fmtSize(d.total)}`}>
                <span className="ico"><Icon name="drive" size={15} /></span>
                <span className="lbl">{d.label || `Локальный диск (${d.letter}:)`}</span>
                <span className="hint">{d.total ? Math.round(d.free / 1024 / 1024 / 1024) + ' ГБ' : ''}</span>
                {d.total > 0 && (
                  <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, background: 'var(--border)' }}>
                    <span style={{ display: 'block', height: '100%', width: pct + '%', background: pct > 90 ? 'var(--danger)' : 'var(--accent)', opacity: 0.55 }} />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {allowNetDrive && (
          <div className="side-section">
            <div className="side-title">
              <span>Сеть</span>
              <span className="side-toolbar">
                <button className="icon-btn sm" title="Подключить сетевой диск" onClick={onMapDialog}><Icon name="plus" size={13} /></button>
                <button className="icon-btn sm" title={netOpen ? 'Свернуть' : 'Развернуть'} onClick={() => setNetOpen(!netOpen)}>
                  <Icon name={netOpen ? 'chevron-down' : 'chevron-right'} size={12} />
                </button>
              </span>
            </div>
            {netOpen && netDrives.length === 0 && <div className="side-empty">Нет подключённых сетевых дисков.</div>}
            {netOpen && netDrives.map((d) => (
              <div key={d.unc} className={'side-item' + (activeUri === d.path ? ' active' : '')} onClick={() => onOpenUri(d.path)} title={`${d.unc} — кнопка ⟳ переподключает с вводом пароля`}>
                <span className="ico"><Icon name="network" size={15} /></span>
                <span className="lbl">{d.unc.split('\\').filter(Boolean).slice(-1)[0] || d.unc}</span>
                <span className="hint">{d.letter}:</span>
                <span className="side-toolbar">
                  <button className="icon-btn sm" title="Переподключить (спросит пароль)" onClick={(e) => { e.stopPropagation(); onReconnectDrive(d); }}><Icon name="sync" size={11} /></button>
                  <button className="icon-btn sm" title="Отключить" onClick={(e) => { e.stopPropagation(); onUnmap(d.letter); }}><Icon name="x" size={12} /></button>
                </span>
              </div>
            ))}
          </div>
        )}

        {syncthing.enabled && (
          <div className="side-section">
            <div className="side-title">
              <span>Syncthing</span>
              <span className={'dot ' + (st ? 'ok' : syncthing.error ? 'err' : '')} style={{ width: 7, height: 7, borderRadius: 4, background: st ? 'var(--ok)' : syncthing.error ? 'var(--danger)' : 'var(--muted-2)', display: 'inline-block' }} />
              <span className="side-toolbar">
                <button className="icon-btn sm" title={syncOpen ? 'Свернуть' : 'Развернуть'} onClick={() => setSyncOpen(!syncOpen)}>
                  <Icon name={syncOpen ? 'chevron-down' : 'chevron-right'} size={12} />
                </button>
              </span>
            </div>
            {!st && syncthing.error && <div className="side-empty" style={{ color: 'var(--danger)' }}>{syncthing.error}</div>}
            {!st && !syncthing.error && <div className="side-empty">Подключение к Syncthing…</div>}
            {st && syncOpen && (
              <>
                <div className="syn-head">
                  <span className="mono">{st.short}</span>
                  <span className="muted">v{st.version}</span>
                </div>
                {st.folders.length === 0 && <div className="side-empty">Папок нет</div>}
                {st.folders.slice(0, 6).map((f: any) => (
                  <div className="syn-folder" key={f.id} title={`${f.path || ''} — осталось ${fmtSize(f.needBytes || 0)}`}>
                    <div className="syn-row">
                      <Icon name="folder" size={12} />
                      <span className="syn-name">{f.label}</span>
                      <span className="syn-pct">{f.completion != null ? Math.floor(f.completion) + '%' : '—'}</span>
                    </div>
                    <div className="syn-bar"><span style={{ width: (f.completion || 0) + '%' }} /></div>
                  </div>
                ))}
                <div className="syn-devices">
                  {st.devices.slice(0, 8).map((d: any) => (
                    <div className="syn-dev" key={d.id} title={d.address || d.id}>
                      <span className={'syn-dot ' + (d.connected ? 'on' : 'off')} />
                      <span className="syn-name">{d.name}</span>
                    </div>
                  ))}
                </div>
                {(st.pending.devices > 0 || st.pending.folders > 0) && (
                  <div className="side-empty" style={{ color: 'var(--warn)' }}>Ожидают подтверждения: {st.pending.devices} устройств, {st.pending.folders} папок</div>
                )}
              </>
            )}
          </div>
        )}

        <div className="side-section">
          <div className="side-title"><span>Сервис</span></div>
          <div className="side-item" onClick={onOpenConfig}>
            <span className="ico"><Icon name="folder" size={15} /></span>
            <span className="lbl">Папка настроек</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
