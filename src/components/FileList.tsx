import React, { useEffect, useRef, useState } from 'react';
import { Entry, SortKey } from '../types';
import { FileIcon, Icon } from '../lib/icons';
import { fileKind, fmtDate, fmtMode, fmtSize } from '../lib/format';

type Props = {
  entries: Entry[];
  cursor: number;
  selected: Set<string>;
  active: boolean;
  sortBy: SortKey;
  sortDir: 'asc' | 'desc';
  rowHeight: number;
  dateFormat: 'short' | 'long' | 'iso';
  showIcons: boolean;
  loading: boolean;
  error: string | null;
  emptyHint?: string;
  onSort: (k: SortKey) => void;
  onCursor: (i: number, mods?: { shift: boolean; ctrl: boolean }) => void;
  onOpen: (e: Entry, i: number) => void;
  onContext: (e: React.MouseEvent, entry: Entry | null, index: number) => void;
  onRowAction?: (action: string, entry: Entry) => void;
};

export function FileList(p: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(600);
  const rowH = p.rowHeight;

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    setViewH(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const top = p.cursor * rowH;
    if (top < el.scrollTop || top + rowH > el.scrollTop + el.clientHeight) {
      el.scrollTop = Math.max(0, top - Math.floor(el.clientHeight / 2) + rowH);
    }
  }, [p.cursor, rowH]);

  const total = p.entries.length;
  const start = Math.max(0, Math.floor(scrollTop / rowH) - 6);
  const end = Math.min(total, Math.ceil((scrollTop + viewH) / rowH) + 6);
  const slice = p.entries.slice(start, end);

  const SortIcon = ({ k }: { k: SortKey }) =>
    p.sortBy === k ? <span className="sort-ind"><Icon name={p.sortDir === 'asc' ? 'arrow-up' : 'arrow-down'} size={11} /></span> : null;

  return (
    <>
      <div className="list-head">
        <div className={'hcol col-name' + (p.sortBy === 'name' ? ' sorted' : '')} onClick={() => p.onSort('name')}>Имя <SortIcon k="name" /></div>
        <div className={'hcol col-size' + (p.sortBy === 'size' ? ' sorted' : '')} onClick={() => p.onSort('size')}>Размер <SortIcon k="size" /></div>
        <div className={'hcol col-date' + (p.sortBy === 'mtime' ? ' sorted' : '')} onClick={() => p.onSort('mtime')}>Изменён <SortIcon k="mtime" /></div>
        <div className="hcol col-mode">Права</div>
      </div>
      <div
        className="list-body"
        ref={bodyRef}
        tabIndex={0}
        onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
        onContextMenu={(e) => { e.preventDefault(); p.onContext(e, null, -1); }}
      >
        {p.error && <div className="list-error">{p.error}</div>}
        {!p.error && total === 0 && !p.loading && (
          <div className="list-empty">
            <Icon name="folder-open" size={34} style={{ opacity: 0.25 }} />
            <div className="big">Папка пуста</div>
            {p.emptyHint && <div className="sub">{p.emptyHint}</div>}
          </div>
        )}
        <div style={{ height: total * rowH, position: 'relative' }}>
          {slice.map((e, i) => {
            const idx = start + i;
            const kind = fileKind(e.name, e.isDir);
            const isSel = p.selected.has(e.uri);
            const isCursor = idx === p.cursor;
            return (
              <div
                key={e.uri}
                className={'file-row' + (isSel ? ' selected' : '') + (isCursor ? ' cursor' : '')}
                style={{ position: 'absolute', top: idx * rowH, left: 0, right: 0, height: rowH }}
                onMouseDown={(ev) => {
                  if (ev.button === 2) { p.onCursor(idx, { shift: ev.shiftKey, ctrl: ev.ctrlKey }); return; }
                  if (ev.shiftKey || ev.ctrlKey) ev.preventDefault();
                  p.onCursor(idx, { shift: ev.shiftKey, ctrl: ev.ctrlKey });
                }}
                onDoubleClick={() => p.onOpen(e, idx)}
                onContextMenu={(ev) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                  if (!isSel) { p.onCursor(idx); }
                  p.onContext(ev, e, idx);
                }}
              >
                <div className="fname">
                  {p.showIcons && (e.synthetic ? (
                    <span className="file-icon kind-dir" style={{ color: 'var(--muted)' }}><Icon name="arrow-up" size={rowH > 30 ? 17 : 15} /></span>
                  ) : (
                    <FileIcon kind={kind} size={rowH > 30 ? 18 : 16} />
                  ))}
                  <span className={'nm' + (e.hidden ? ' dim' : '')} title={e.name}>{e.name}</span>
                  {e.isLink && <span className="badge">link</span>}
                  {e.encrypted && <span className="badge warn"><Icon name="lock" size={9} /></span>}
                </div>
                <div className="fsize">{e.isDir ? '' : fmtSize(e.size)}</div>
                <div className="fdate">{e.synthetic ? '' : fmtDate(e.mtime, p.dateFormat)}</div>
                <div className="fmode">{e.mode ? fmtMode(e.mode) : ''}</div>
                <div className="row-actions" onClick={(ev) => ev.stopPropagation()}>
                  {p.onRowAction && (
                    <>
                      <button className="icon-btn sm" title="Просмотр" onClick={() => p.onRowAction!('view', e)}><Icon name="eye" size={13} /></button>
                      <button className="icon-btn sm" title="Редактировать" onClick={() => p.onRowAction!('edit', e)}><Icon name="edit" size={13} /></button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {p.loading && <div className="list-loading"><div className="spinner" /></div>}
      </div>
    </>
  );
}
