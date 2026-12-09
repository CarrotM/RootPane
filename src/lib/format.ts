const UNITS = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ', 'ПБ'];

export function fmtSize(n: number, compact = false): string {
  if (!n || n < 0) return '—';
  if (n < 1024) return `${n} Б`;
  let i = 0;
  let v = n;
  while (v >= 1024 && i < UNITS.length - 1) { v /= 1024; i++; }
  const s = v >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1);
  return compact ? `${s}${UNITS[i][0]}` : `${s} ${UNITS[i]}`;
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const pad = (n: number) => String(n).padStart(2, '0');

export function fmtDate(ms: number, mode: 'short' | 'long' | 'iso' = 'short'): string {
  if (!ms) return '—';
  const d = new Date(ms);
  if (isNaN(d.getTime())) return '—';
  if (mode === 'iso') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  if (mode === 'short') {
    if (!sameYear) return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
    return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtMode(mode?: number): string {
  if (!mode) return '';
  const type = (mode & 0o170000) === 0o040000 ? 'd' : (mode & 0o170000) === 0o120000 ? 'l' : '-';
  const bits = ['r', 'w', 'x', 'r', 'w', 'x', 'r', 'w', 'x'];
  let out = type;
  for (let i = 0; i < 9; i++) out += mode & (1 << (8 - i)) ? bits[i] : '-';
  return out;
}

export function fmtChmod(mode?: number): string {
  if (!mode) return '';
  return (mode & 0o777).toString(8).padStart(3, '0');
}

export type FileKind = 'dir' | 'archive' | 'image' | 'video' | 'audio' | 'code' | 'text' | 'pdf' | 'doc' | 'table' | 'file';

const EXT_KIND: Record<string, FileKind> = {};
const put = (kind: FileKind, list: string) => list.split(' ').forEach((e) => (EXT_KIND[e] = kind));

put('archive', 'zip 7z rar tar gz tgz bz2 xz zst iso cab wim jar war apk epub lz4 lzma tbz2 txz');
put('image', 'png jpg jpeg gif webp bmp svg ico avif tif tiff heic psd');
put('video', 'mp4 mkv avi mov webm m4v flv wmv mpg mpeg');
put('audio', 'mp3 wav flac ogg m4a aac opus wma');
put('code', 'js jsx ts tsx php py rb go rs java c cpp h hpp cs css scss less html htm xml json yaml yml toml ini conf env sh bash zsh ps1 sql vue svelte lua pl twig blade mustache graphql proto dockerfile makefile');
put('table', 'csv tsv tab');
put('text', 'txt md log rst nfo bat cmd properties cfg');
put('pdf', 'pdf');
put('doc', 'doc docx xls xlsx ppt pptx odt ods rtf');

export function fileKind(name: string, isDir?: boolean): FileKind {
  if (isDir) return 'dir';
  const lower = name.toLowerCase();
  if (lower === 'dockerfile' || lower === 'makefile') return 'code';
  const ext = lower.includes('.') ? lower.split('.').pop() || '' : '';
  return EXT_KIND[ext] || 'file';
}

export const KIND_COLORS: Record<FileKind, string> = {
  dir: 'var(--icon-dir)',
  archive: 'var(--icon-archive)',
  image: 'var(--icon-image)',
  video: 'var(--icon-video)',
  audio: 'var(--icon-audio)',
  code: 'var(--icon-code)',
  text: 'var(--icon-text)',
  pdf: 'var(--icon-pdf)',
  doc: 'var(--icon-doc)',
  table: 'var(--icon-image)',
  file: 'var(--icon-file)'
};

export function pathSegments(uri: string): { label: string; uri: string }[] {
  if (uri.startsWith('sftp://')) {
    const rest = uri.slice(7);
    const i = rest.indexOf('/');
    const sid = rest.slice(0, i);
    const p = rest.slice(i);
    const parts = p.split('/').filter(Boolean);
    const out: { label: string; uri: string }[] = [{ label: 'sftp', uri: `sftp://${sid}/` }];
    let cur = '';
    for (const part of parts) {
      cur += '/' + part;
      out.push({ label: part, uri: `sftp://${sid}${cur}` });
    }
    return out;
  }
  if (uri.startsWith('arc://')) {
    const m = uri.match(/^arc:\/\/([^!]+)!\/(.*)$/);
    if (!m) return [{ label: uri, uri }];
    const out: { label: string; uri: string }[] = [{ label: '🗜', uri }];
    let cur = '';
    for (const part of m[2].split('/').filter(Boolean)) {
      cur += (cur ? '/' : '') + part;
      out.push({ label: part, uri: `arc://${m[1]}!/${cur}` });
    }
    return out;
  }
  const win = uri.match(/^([a-zA-Z]:)[\\/](.*)$/);
  if (win) {
    const parts = win[2].split(/[\\/]/).filter(Boolean);
    const out: { label: string; uri: string }[] = [{ label: win[1] + '\\', uri: win[1] + '\\' }];
    let cur = win[1] + '\\';
    for (const p of parts) {
      cur = cur.endsWith('\\') ? cur + p : cur + '\\' + p;
      out.push({ label: p, uri: cur });
    }
    return out;
  }
  if (uri.startsWith('\\\\')) {
    const parts = uri.slice(2).split(/[\\/]/).filter(Boolean);
    const out: { label: string; uri: string }[] = [];
    let cur = '\\\\';
    for (const p of parts) {
      cur = cur.endsWith('\\') ? cur + p : cur + '\\' + p;
      out.push({ label: p, uri: cur });
    }
    return out;
  }
  return [{ label: uri, uri }];
}

export function shortUri(uri: string, home: string): string {
  if (!uri) return '';
  if (home && uri.toLowerCase().startsWith(home.toLowerCase())) return '~' + uri.slice(home.length);
  return uri;
}
