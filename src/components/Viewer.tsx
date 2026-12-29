import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../lib/icons';
import { api, errText } from '../api';
import { fmtDate, fmtSize } from '../lib/format';
import { extOf, isCsv, isMedia, isModel, isTextExt } from '../lib/lang';
import { ModelView } from './ModelView';
import { detectDelimiter, parseCsv, toCsv, delimiterName } from '../lib/csv';
import { CodeView } from './CodeView';

const b64ToText = (b64: string) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
};
const toFzUrl = (p: string) => 'fzfile://' + encodeURI(p.replace(/\\/g, '/').replace(/^([^/])/, '/$1')).replace(/#/g, '%23').replace(/\?/g, '%3F');

type Mode = 'loading' | 'error' | 'code' | 'bigtext' | 'csv' | 'csvpage' | 'json' | 'image' | 'video' | 'audio' | 'pdf' | 'binary' | 'model' | 'doc' | 'sheets' | 'slides';

export function ViewerOverlay({
  uri,
  name,
  size,
  mtime,
  settings,
  theme,
  onEdit,
  onEditPage,
  onClose
}: {
  uri: string;
  name: string;
  size: number;
  mtime: number;
  settings: any;
  theme: 'dark' | 'light';
  onEdit: () => void;
  onEditPage?: (offset: number) => void;
  onClose: () => void;
}) {
  const media = isMedia(name);
  const [hintExt, setHintExt] = useState('');
  const baseExt = extOf(name);
  const effExt = hintExt && hintExt !== baseExt ? hintExt : baseExt;
  const csv = isCsv(name) || effExt === 'csv' || effExt === 'tsv';
  const json = ['json', 'jsonc', 'geojson'].includes(baseExt) || effExt === 'json';
  const textish = isTextExt(name) || csv || json || !!hintExt;
  const langName = effExt && effExt !== baseExt ? `${name}.${effExt}` : name;
  const pageSize = (settings?.viewer?.pageSizeKb || 256) * 1024;

  const [mode, setMode] = useState<Mode>('loading');
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [pretty, setPretty] = useState(true);
  const [view, setView] = useState<'auto' | 'text' | 'table'>('auto');
  const [rows, setRows] = useState<string[][]>([]);
  const [csvLimit, setCsvLimit] = useState(3000);
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvDone, setCsvDone] = useState(false);
  const csvLoadingRef = useRef(false);
  const csvDoneRef = useRef(false);
  const delimRef = useRef('\t');
  const [delim, setDelim] = useState('\t');
  const [header, setHeader] = useState(!!settings?.viewer?.csvHeader);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [page, setPage] = useState({ offset: 0, loaded: 0, total: size });
  const [editCell, setEditCell] = useState<{ r: number; c: number; value: string } | null>(null);
  const [isFull, setIsFull] = useState(false);
  const [enc, setEnc] = useState('auto');
  const [detected, setDetected] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoPreparing, setVideoPreparing] = useState(false);
  const [videoError, setVideoError] = useState('');
  const videoTriedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoFallbackUrlRef = useRef('');
  const [docHtml, setDocHtml] = useState('');
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[]>([]);
  const [slides, setSlides] = useState<string[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sq, setSq] = useState('');
  const [sRegex, setSRegex] = useState(false);
  const [sCase, setSCase] = useState(false);
  const [sNonce, setSNonce] = useState(0);
  const [sBack, setSBack] = useState(false);

  const loadChunkText = async (offset: number) => {
    const r = await api.fs.readChunkText(uri, offset, pageSize, enc === 'auto' ? undefined : enc);
    setDetected(r.encoding);
    setPage({ offset, loaded: r.usedBytes || pageSize, total: r.size });
    return { chunk: r.text, size: r.size, eof: r.eof, encoding: r.encoding, usedBytes: r.usedBytes || 0 };
  };

  const loadPageText = async (offset: number) => {
    const { chunk } = await loadChunkText(offset);
    setText(chunk);
    setMode('bigtext');
  };

  const showAsText = async () => {
    try {
      if (size <= 2.5 * 1024 * 1024) {
        const r = await api.fs.readText(uri, undefined, enc === 'auto' ? undefined : enc);
        setDetected(r.encoding || '');
        setText(r.text);
        setMode('code');
      } else {
        await loadPageText(0);
      }
    } catch (e) {
      setError(errText(e));
      setMode('error');
    }
  };

  const loadCsvPage = async (offset: number, append = false) => {
    if (csvLoadingRef.current) return;
    if (append && csvDoneRef.current) return;
    csvLoadingRef.current = true;
    setCsvLoading(true);
    try {
      const { chunk, size: total, usedBytes, eof } = await loadChunkText(offset);
      const d = append && delimRef.current ? delimRef.current : (settings?.viewer?.csvDelimiter && settings.viewer.csvDelimiter !== 'auto' ? settings.viewer.csvDelimiter : detectDelimiter(chunk));
      delimRef.current = d;
      if (!append) setDelim(d);
      const parsed = parseCsv(chunk, d);
      const restBytes = new TextEncoder().encode(parsed.rest).length;
      // сервер уже обрезает текст по границе строки и возвращает реально использованные байты
      const consumed = usedBytes > 0 ? usedBytes : Math.max(1, pageSize - restBytes);
      if (append) setRows((prev) => [...prev, ...parsed.rows]);
      else setRows(parsed.rows);
      setPage({ offset, loaded: consumed, total });
      const done = !!eof || offset + consumed >= total;
      csvDoneRef.current = done;
      setCsvDone(done);
      setMode('csvpage');
    } finally {
      csvLoadingRef.current = false;
      setCsvLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setMode('loading');
    setError('');
    setText('');
    setRows([]);
    setCsvLimit(3000);
    setCsvDone(false);
    csvDoneRef.current = false;
    csvLoadingRef.current = false;
    setCsvLoading(false);
    setDirty(false);
    setVideoFailed(false);
    setVideoPreparing(false);
    setVideoError('');
    videoTriedRef.current = false;
    videoFallbackUrlRef.current = '';
    (async () => {
      try {
        const hint = await api.fs.detect(uri).catch(() => null as any);
        const hExt = hint?.ext || '';
        if (!cancelled) setHintExt(hExt);
        const lExt = hExt && hExt !== extOf(name) ? hExt : extOf(name);
        const lCsv = isCsv(name) || lExt === 'csv' || lExt === 'tsv';
        const lJson = ['json', 'jsonc', 'geojson'].includes(extOf(name)) || lExt === 'json';
        const lText = isTextExt(name) || lCsv || lJson || !!hExt || hint?.kind === 'text' || hint?.kind === 'code';
        if (media) {
          // HEIC/HEIF конвертируется в main (sips/nativeImage), остальные файлы — как есть
          const p = await api.fs.previewImage(uri);
          if (cancelled) return;
          setMediaUrl(toFzUrl(p));
          setMode(media);
          return;
        }
        if (isModel(name)) {
          const p = await api.fs.tempLocal(uri);
          if (cancelled) return;
          setMediaUrl(toFzUrl(p));
          setMode('model');
          return;
        }
        const oExt = extOf(name);
        if (['docx', 'docm', 'xlsx', 'xlsm', 'xls', 'ods', 'pptx'].includes(oExt)) {
          const r: any = await api.doc.preview(uri);
          if (cancelled) return;
          if (r.kind === 'html') { setDocHtml(r.html || ''); setMode('doc'); }
          else if (r.kind === 'sheets') { setSheets(r.sheets || []); setSheetIdx(0); setMode('sheets'); }
          else if (r.kind === 'slides') { setSlides(r.slides || []); setMode('slides'); }
          else { setText(r.text || ''); setMode('code'); }
          return;
        }
        if (lCsv) {
          if (size <= 8 * 1024 * 1024) {
            const r = await api.fs.readText(uri, undefined, enc === 'auto' ? undefined : enc);
            setDetected(r.encoding || '');
            if (cancelled) return;
            const sample = r.text.slice(0, 65536);
            const d = settings?.viewer?.csvDelimiter && settings.viewer.csvDelimiter !== 'auto' ? settings.viewer.csvDelimiter : detectDelimiter(sample);
            const parsed = parseCsv(r.text, d);
            setDelim(d);
            setRows(parsed.rows);
            setCsvLimit(3000);
            setText(r.text);
            setIsFull(true);
            setMode('csv');
          } else {
            await loadCsvPage(0);
          }
          return;
        }
        if (lJson) {
          if (size <= 8 * 1024 * 1024) {
            const r = await api.fs.readText(uri, undefined, enc === 'auto' ? undefined : enc);
            setDetected(r.encoding || '');
            if (cancelled) return;
            setText(r.text);
            setMode('json');
          } else {
            await loadPageText(0);
          }
          return;
        }
        if (lText || !size) {
          if (size <= 2.5 * 1024 * 1024) {
            const r = await api.fs.readText(uri, undefined, enc === 'auto' ? undefined : enc);
            setDetected(r.encoding || '');
            if (cancelled) return;
            setText(r.text);
            setMode('code');
          } else {
            await loadPageText(0);
          }
          return;
        }
        // неизвестное расширение: пробуем понять, текст ли это, и показать его
        try {
          const probe = await api.fs.readText(uri, 8192);
          const sampleText = String(probe.text || '');
          const bad = (sampleText.match(/[ --]/g) || []).length;
          if (sampleText && bad / sampleText.length < 0.02) {
            if (size <= 2.5 * 1024 * 1024) {
              const full = await api.fs.readText(uri, undefined, enc === 'auto' ? undefined : enc);
              setDetected(full.encoding || '');
              setText(full.text);
              setMode('code');
            } else {
              await loadPageText(0);
            }
            return;
          }
        } catch (_) {}
        setMode('binary');
      } catch (e) {
        if (!cancelled) { setError(errText(e)); setMode('error'); }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, enc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); if (searchOpen) { setSearchOpen(false); return; } onClose(); }
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyF' || e.key.toLowerCase() === 'f')) { e.preventDefault(); e.stopPropagation(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, searchOpen]);

  const jsonText = useMemo(() => {
    if (mode !== 'json') return text;
    if (!pretty) return text;
    try { return JSON.stringify(JSON.parse(text), null, 2); } catch (_) { return text; }
  }, [mode, text, pretty]);

  const matcher = useMemo(() => {
    const src = sq.trim();
    if (!src) return null;
    try {
      const fl = sCase ? '' : 'i';
      const re = sRegex ? new RegExp(src, fl) : new RegExp(src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), fl);
      return re;
    } catch (_) {
      return null;
    }
  }, [sq, sRegex, sCase]);

  const filteredRows = useMemo(() => {
    if (!matcher) return rows;
    return rows.filter((r) => r.some((c) => matcher.test(String(c))));
  }, [rows, matcher]);
  const csvDataRows = header ? filteredRows.slice(1) : filteredRows;
  const csvVisibleRows = mode === 'csv' ? csvDataRows.slice(0, csvLimit) : csvDataRows;

  const saveCsv = async () => {
    setSaving(true);
    try {
      await api.fs.writeText(uri, toCsv(rows, delim));
      setDirty(false);
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  };

  const isTable = csv && (view === 'table' || (view === 'auto' && (mode === 'csv' || mode === 'csvpage')));
  const isTextMode = !isTable;

  const pageNext = async () => {
    const nextOffset = page.offset + Math.max(1, page.loaded);
    if (nextOffset >= page.total) return;
    if (mode === 'csvpage') await loadCsvPage(nextOffset, true);
    else await loadPageText(nextOffset);
  };
  const pagePrev = async () => {
    const prev = Math.max(0, page.offset - Math.max(1, page.loaded || pageSize));
    await loadPageText(prev);
  };
  const onCsvScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight < el.scrollHeight - 120) return;
    if (mode === 'csv') {
      if (csvLimit < csvDataRows.length) setCsvLimit((n) => Math.min(csvDataRows.length, n + 3000));
    } else if (mode === 'csvpage') {
      if (csvLoadingRef.current || csvDoneRef.current) return;
      const nextOffset = page.offset + Math.max(1, page.loaded);
      if (nextOffset < page.total) void loadCsvPage(nextOffset, true);
    }
  };

  useEffect(() => {
    const onScroll = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.closest && t.closest('.cm-editor')))) return;
      const scroller = document.querySelector('.overlay .csv-scroll, .overlay .viewer-text') as HTMLElement | null;
      if (!scroller) return;
      const step = Math.max(120, scroller.clientHeight * 0.9);
      let d = 0;
      if (e.key === 'ArrowDown') d = 40;
      else if (e.key === 'ArrowUp') d = -40;
      else if (e.key === 'PageDown') d = step;
      else if (e.key === 'PageUp') d = -step;
      else if (e.key === 'Home') { scroller.scrollTop = 0; e.preventDefault(); return; }
      else if (e.key === 'End') { scroller.scrollTop = scroller.scrollHeight; e.preventDefault(); return; }
      if (d) { scroller.scrollTop += d; e.preventDefault(); }
    };
    window.addEventListener('keydown', onScroll);
    return () => window.removeEventListener('keydown', onScroll);
  }, [mode]);

  useEffect(() => {
    if (mode === 'code' || mode === 'json') {
      const t = setTimeout(() => (document.querySelector('.overlay .cm-content') as HTMLElement | null)?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [mode, text]);

  const startVideoFallback = async () => {
    if (videoTriedRef.current) return;
    videoTriedRef.current = true;
    setVideoPreparing(true);
    setVideoError('');
    try {
      const p = await (api.fs as any).previewVideo(uri);
      const u = toFzUrl(p);
      videoFallbackUrlRef.current = u;
      setMediaUrl(u);
    } catch (e) {
      setVideoError(errText(e));
      setVideoFailed(true);
    } finally {
      setVideoPreparing(false);
    }
  };

  useEffect(() => {
    if (mode !== 'video' || videoFailed || videoPreparing) return;
    const t = setTimeout(() => {
      const v = videoRef.current;
      if (!v || v.readyState >= 2) return;
      if (videoTriedRef.current) {
        if (videoFallbackUrlRef.current && mediaUrl === videoFallbackUrlRef.current) {
          setVideoError('Не удалось воспроизвести видео после подготовки');
          setVideoFailed(true);
        }
        return;
      }
      void startVideoFallback();
    }, 3200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, mediaUrl, videoFailed, videoPreparing, uri]);

  const headerCells = rows[0] || [];

  const jumpSearch = (back: boolean) => {
    setSBack(back);
    setSNonce((n) => n + 1);
  };

  const markParts = (src: string): React.ReactNode[] => {
    if (!matcher) return [src];
    const out: React.ReactNode[] = [];
    let last = 0;
    let hits = 0;
    const re = new RegExp(matcher.source, matcher.flags.includes('g') ? matcher.flags : matcher.flags + 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) && hits < 500) {
      if (m.index > last) out.push(src.slice(last, m.index));
      out.push(<mark key={'m' + m.index + hits} className="hl">{m[0]}</mark>);
      last = m.index + m[0].length;
      hits++;
      if (!m[0].length) re.lastIndex++;
    }
    if (last < src.length) out.push(src.slice(last));
    return out;
  };

  return (
    <div className="overlay">
      <div className="overlay-head">
        <div className="doc-name">
          <Icon name={media === 'image' ? 'image' : media === 'video' ? 'play' : media === 'audio' ? 'music' : csv ? 'table' : json ? 'braces' : 'file'} size={15} style={{ color: 'var(--accent)' }} />
          <span>{name}</span>
          {dirty && <span className="dirty-dot" title="Не сохранено" />}
        </div>
        <div className="doc-path">{uri}</div>
        <div className="spacer" />
        {csv && (
          <>
            <div className="segmented">
              <button className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}><Icon name="table" size={12} />Таблица</button>
              <button className={view === 'text' ? 'active' : ''} onClick={() => setView('text')}><Icon name="code" size={12} />Текст</button>
            </div>
            {mode === 'csv' && dirty && (
              <button className="btn sm primary" onClick={saveCsv} disabled={saving}>
                {saving ? <div className="spinner" /> : <Icon name="save" size={12} />}Сохранить
              </button>
            )}
          </>
        )}
        {json && mode === 'json' && (
          <button className="btn sm" onClick={() => setPretty(!pretty)}><Icon name="braces" size={12} />{pretty ? 'Форматированный' : 'Исходный'}</button>
        )}
        {(textish || csv) && (
          <select className="input" style={{ height: 26, width: 160, padding: '0 8px' }} value={enc} onChange={(e) => setEnc(e.target.value)} title={'Кодировка файла' + (detected ? ' (определена: ' + detected + ')' : '')}>
            {['auto', 'utf-8', 'windows-1251', 'koi8-r', 'iso-8859-5', 'windows-1252', 'utf-16le', 'utf-16be'].map((e) => <option key={e} value={e}>{e === 'auto' ? 'кодировка: авто' : e}</option>)}
          </select>
        )}
        {(mode === 'bigtext' || mode === 'csvpage') && onEditPage && (
          <button className="btn sm" onClick={() => onEditPage(page.offset)}><Icon name="edit" size={13} />Править страницу</button>
        )}
        {!media && <button className="btn sm" onClick={onEdit}><Icon name="edit" size={13} />Редактировать</button>}
        <button className="btn sm" onClick={() => api.fs.open(uri)}><Icon name="external" size={13} />Внешним</button>
        <button className="icon-btn" onClick={onClose} title="Закрыть (Esc)"><Icon name="x" size={15} /></button>
      </div>

      {searchOpen && (
        <div className="find-bar">
          <Icon name="search" size={13} />
          <input
            className="input"
            autoFocus
            placeholder="Найти… (Ctrl+F, Esc — закрыть)"
            value={sq}
            onChange={(e) => { setSq(e.target.value); setSNonce((n) => n + 1); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); jumpSearch(e.shiftKey); }
              if (e.key === 'Escape') { e.preventDefault(); setSearchOpen(false); }
            }}
            style={{ flex: 1, minWidth: 180 }}
          />
          <button className={'btn sm' + (sRegex ? ' primary' : '')} title="Регулярное выражение" onClick={() => setSRegex(!sRegex)}><span className="mono">.*</span></button>
          <button className={'btn sm' + (sCase ? ' primary' : '')} title="Учитывать регистр" onClick={() => setSCase(!sCase)}>Aa</button>
          <button className="btn sm" onClick={() => jumpSearch(true)} title="Предыдущее совпадение (Shift+Enter)"><Icon name="arrow-up" size={12} /></button>
          <button className="btn sm" onClick={() => jumpSearch(false)} title="Следующее совпадение (Enter)"><Icon name="arrow-down" size={12} /></button>
          {(mode === 'csv' || mode === 'csvpage') && <span className="mono muted">{filteredRows.length} строк</span>}
          <button className="icon-btn" onClick={() => setSearchOpen(false)} title="Закрыть"><Icon name="x" size={13} /></button>
        </div>
      )}

      <div className="overlay-body">
        <div className="viewer-body" style={{ position: 'relative', flexDirection: 'column' }}>
          {mode === 'loading' && <div style={{ margin: 'auto' }}><div className="spinner" /></div>}
          {mode === 'error' && <div className="list-error" style={{ margin: 'auto', maxWidth: 560 }}>{error}</div>}

          {mode === 'image' && !imgFailed && (
            <img
              className="viewer-image"
              src={mediaUrl}
              alt={name}
              onError={async () => {
                try {
                  try {
                    const p = await api.fs.previewImage(uri);
                    if (p && toFzUrl(p) !== mediaUrl) { setMediaUrl(toFzUrl(p)); return; }
                  } catch (_) {}
                  try {
                    const r = await api.fs.readBinary(uri);
                    const ext = name.split('.').pop()!.toLowerCase();
                    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : ext === 'avif' ? 'image/avif' : 'image/png';
                    setMediaUrl('data:' + mime + ';base64,' + r.base64);
                    return;
                  } catch (_) {}
                  setImgFailed(true);
                } catch (_) {
                  setImgFailed(true);
                }
              }}
            />
          )}
          {mode === 'image' && imgFailed && (
            <div className="list-empty" style={{ position: 'static', margin: 'auto' }}>
              <Icon name="image" size={34} style={{ opacity: 0.25 }} />
              <div className="big">Не удалось показать изображение</div>
              <div className="sub">Формат не поддерживается встроенным просмотрщиком.</div>
              <div className="flex" style={{ marginTop: 10 }}>
                <button className="btn sm" onClick={showAsText}><Icon name="code" size={13} />Показать как текст</button>
                <button className="btn sm" onClick={() => api.fs.open(uri)}><Icon name="external" size={13} />Внешним приложением</button>
              </div>
            </div>
          )}
          {mode === 'video' && (
            <div className="media-wrap">
              {!videoFailed ? (
                <>
                  <video
                    key={mediaUrl}
                    ref={videoRef}
                    className={'viewer-video' + (videoPreparing ? ' preparing' : '')}
                    src={mediaUrl}
                    controls
                    autoPlay={false}
                    onError={() => {
                      if (videoFallbackUrlRef.current && mediaUrl === videoFallbackUrlRef.current) {
                        setVideoFailed(true); setVideoPreparing(false); return;
                      }
                      if (videoTriedRef.current) return;
                      void startVideoFallback();
                    }}
                  />
                  {videoPreparing && <div className="media-note"><div className="spinner" /> Подготовка видео для просмотра…</div>}
                </>
              ) : (
                <div className="list-empty" style={{ position: 'static', margin: 'auto', maxWidth: 560 }}>
                  <Icon name="play" size={34} style={{ opacity: 0.25 }} />
                  <div className="big">Не удалось воспроизвести видео</div>
                  <div className="sub">{videoError || 'Формат или кодек не поддерживается встроенным просмотрщиком.'}</div>
                  <div className="flex" style={{ marginTop: 10 }}>
                    <button className="btn sm" onClick={() => api.fs.open(uri)}><Icon name="external" size={13} />Открыть внешним приложением</button>
                  </div>
                </div>
              )}
            </div>
          )}
          {mode === 'audio' && (
            <div className="media-wrap audio">
              <div className="audio-badge"><Icon name="music" size={34} /></div>
              <audio src={mediaUrl} controls />
              <div className="muted">{name}</div>
            </div>
          )}
          {mode === 'pdf' && (
            <div className="media-wrap">
              <embed src={mediaUrl} type="application/pdf" className="viewer-pdf" />
              <div className="field-hint" style={{ marginTop: 8 }}>Если PDF не отображается — «Открыть внешним приложением».</div>
            </div>
          )}
          {mode === 'model' && <ModelView url={mediaUrl} uri={uri} ext={extOf(name)} name={name} />}
          {mode === 'doc' && (
            <iframe
              className="doc-frame"
              sandbox=""
              srcDoc={`<style>body{font:14px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#1b1f29;background:#fff;padding:24px 32px;max-width:900px}h1,h2,h3{margin:18px 0 8px}table{border-collapse:collapse}td,th{border:1px solid #cfd6e4;padding:4px 8px}img{max-width:100%}</style>` + docHtml}
            />
          )}
          {mode === 'sheets' && sheets.length > 0 && (
            <div className="office-sheets">
              <div className="csv-bar">
                {sheets.map((sh, i) => (
                  <button key={sh.name + i} className={'btn sm' + (i === sheetIdx ? ' primary' : '')} onClick={() => setSheetIdx(i)}>{sh.name}</button>
                ))}
                <span className="grow" />
                <span className="mono muted">{sheets[sheetIdx]?.rows.length || 0} строк</span>
              </div>
              <div className="csv-scroll">
                <table className="csv-table">
                  <tbody>
                    {(sheets[sheetIdx]?.rows || []).map((r, ri) => (
                      <tr key={ri}>
                        <td className="rownum">{ri + 1}</td>
                        {r.map((c, ci) => <td key={ci}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {mode === 'slides' && (
            <div className="slides">
              {slides.map((t, i) => (
                <div className="slide" key={i}>
                  <div className="slide-no">Слайд {i + 1}</div>
                  <pre>{t || '—'}</pre>
                </div>
              ))}
            </div>
          )}
          {mode === 'binary' && (
            <div className="list-empty" style={{ position: 'static', margin: 'auto' }}>
              <Icon name="file" size={34} style={{ opacity: 0.25 }} />
              <div className="big">Предпросмотр недоступен</div>
              <div className="sub">Бинарный файл {fmtSize(size)}. Можно попробовать открыть его как текст.</div>
              <div className="flex" style={{ marginTop: 10 }}>
                <button className="btn sm" onClick={showAsText}><Icon name="code" size={13} />Показать как текст</button>
                <button className="btn sm" onClick={() => api.fs.open(uri)}><Icon name="external" size={13} />Внешним приложением</button>
              </div>
            </div>
          )}

          {(mode === 'code' || mode === 'json' || (mode === 'bigtext' && isTextMode)) && (
            <div className="viewer-code">
              {mode === 'bigtext' ? (
                <>
                  <div className="bigbar">
                    <button className="btn sm" onClick={pagePrev} disabled={page.offset === 0}><Icon name="chevron-left" size={12} />Назад</button>
                    <button className="btn sm" onClick={pageNext} disabled={page.offset + pageSize >= page.total}><Icon name="chevron-right" size={12} />Вперёд</button>
                    <span className="mono">смещение {fmtSize(page.offset)} из {fmtSize(page.total)}</span>
                    <input
                      className="input"
                      style={{ width: 160 }}
                      type="range"
                      min={0}
                      max={Math.max(0, page.total - 1)}
                      step={pageSize}
                      value={page.offset}
                      onChange={(e) => loadPageText(Number(e.target.value))}
                    />
                    <span className="badge">большой файл · по {settings?.viewer?.pageSizeKb || 256} КБ</span>
                  </div>
                  <pre className="viewer-text">{matcher ? markParts(text) : text}</pre>
                </>
              ) : (
                <CodeView
                  text={mode === 'json' ? jsonText : text}
                  name={langName}
                  theme={theme}
                  fontSize={settings?.editor?.fontSize || 12.5}
                  wrap={!!settings?.editor?.wordWrap}
                  search={sq}
                  searchRegex={sRegex}
                  searchCase={sCase}
                  searchNonce={sNonce}
                  searchBack={sBack}
                />
              )}
            </div>
          )}

          {isTable && (mode === 'csv' || mode === 'csvpage') && (
            <div className="csv-wrap">
              <div className="csv-bar">
                <Icon name="table" size={13} />
                <span className="mono">{filteredRows.length} строк · {Math.max(...rows.map((r) => r.length), 0)} колонок</span>
                <span className="badge">разделитель: {delimiterName(delim)}</span>
                <label className="checkbox" style={{ padding: 0, fontSize: 11.5 }}>
                  <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />первая строка — заголовок
                </label>
                {mode === 'csvpage' && (
                  <>
                    {!csvDone && (
                      <button className="btn sm" onClick={() => void pageNext()} disabled={csvLoading}>
                        {csvLoading ? <div className="spinner" /> : <Icon name="chevron-right" size={12} />}Загрузить ещё
                      </button>
                    )}
                    <span className="mono muted">{fmtSize(page.offset + page.loaded)} / {fmtSize(page.total)}</span>
                  </>
                )}
                {mode === 'csv' && csvDataRows.length > 3000 && (
                  <>
                    {csvLimit < csvDataRows.length && (
                      <button className="btn sm" onClick={() => setCsvLimit((n) => Math.min(csvDataRows.length, n + 3000))}><Icon name="chevron-right" size={12} />Показать ещё 3000</button>
                    )}
                    <span className="mono muted">показано {Math.min(csvLimit, csvDataRows.length)} из {csvDataRows.length}</span>
                  </>
                )}
                <span className="grow" />
                {mode === 'csvpage' && <span className="badge warn">загрузка по мере прокрутки</span>}
                {mode === 'csv' && <span className="badge ok">полный файл · можно править</span>}
              </div>
              <div className="csv-scroll" onScroll={onCsvScroll}>
                <table className="csv-table">
                  <thead>
                    <tr>
                      <th className="csv-num" />
                      {(header ? headerCells : (rows[0] || [])).map((c, i) => (
                        <th key={i} title={header ? String(c) : 'Колонка ' + (i + 1)}>{header ? String(c) : i + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {csvVisibleRows.map((r, ri) => {
                      const realIndex = rows.indexOf(r);
                      return (
                        <tr key={ri}>
                          <td className="csv-num">{realIndex + 1}</td>
                          {r.map((cell, ci) => (
                            <td
                              key={ci}
                              title={String(cell)}
                              onDoubleClick={() => { if (mode === 'csv') setEditCell({ r: realIndex, c: ci, value: String(cell) }); }}
                              className={mode === 'csv' ? 'editable' : ''}
                            >
                              {editCell && editCell.r === realIndex && editCell.c === ci ? (
                                <input
                                  autoFocus
                                  value={editCell.value}
                                  onChange={(e) => setEditCell({ ...editCell, value: e.target.value })}
                                  onBlur={() => {
                                    const next = rows.map((row, i) => (i === realIndex ? row.map((x, j) => (j === ci ? editCell.value : x)) : row));
                                    setRows(next);
                                    setDirty(true);
                                    setEditCell(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                    if (e.key === 'Escape') setEditCell(null);
                                  }}
                                />
                              ) : (
                                String(cell)
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {mode === 'csv' && csvDataRows.length > 3000 && <div className="field-hint" style={{ padding: 8 }}>Показаны строки 1–{Math.min(csvLimit, csvDataRows.length)} из {csvDataRows.length}. Прокрутите таблицу до конца — следующие строки загрузятся автоматически.</div>}
                {mode === 'csvpage' && <div className="field-hint" style={{ padding: 8 }}>{csvLoading ? 'Загрузка следующей страницы…' : csvDone ? `Все строки загружены (${rows.length}).` : `Загружено строк: ${rows.length}. Прокрутите таблицу до конца — следующая страница загрузится автоматически.`}</div>}
              </div>
            </div>
          )}
        </div>

        <div className="viewer-meta">
          <div className="section-title">Свойства</div>
          <div className="meta-row"><span className="k">Имя</span><span className="v">{name}</span></div>
          <div className="meta-row"><span className="k">Размер</span><span className="v">{fmtSize(size)}</span></div>
          <div className="meta-row"><span className="k">Изменён</span><span className="v">{fmtDate(mtime, 'long')}</span></div>
          <div className="meta-row"><span className="k">Тип</span><span className="v">{extOf(name) || 'файл'}</span></div>
          {(textish || csv) && <div className="meta-row"><span className="k">Кодировка</span><span className="v">{enc === 'auto' ? (detected || 'авто') : enc}</span></div>}
          {csv && <div className="meta-row"><span className="k">Строк</span><span className="v">{rows.length}{mode === 'csvpage' ? '+' : ''}</span></div>}
          {csv && <div className="meta-row"><span className="k">Разделитель</span><span className="v">{delimiterName(delim)}</span></div>}
          <div className="meta-row"><span className="k">Путь</span><span className="v">{uri}</span></div>
          <div className="section-title">Действия</div>
          {!media && <button className="btn sm" style={{ width: '100%', marginBottom: 6 }} onClick={onEdit}><Icon name="edit" size={13} />Открыть в редакторе</button>}
          <button className="btn sm" style={{ width: '100%', marginBottom: 6 }} onClick={() => api.fs.open(uri)}><Icon name="external" size={13} />Внешним приложением</button>
          {csv && mode === 'csv' && (
            <button className="btn sm" style={{ width: '100%' }} onClick={saveCsv} disabled={!dirty || saving}><Icon name="save" size={13} />Сохранить таблицу</button>
          )}
        </div>
      </div>
    </div>
  );
}
