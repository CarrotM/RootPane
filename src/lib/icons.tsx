import React from 'react';

const P: Record<string, React.ReactNode> = {
  folder: <><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.4c.6 0 1.2.24 1.65.67L12 7h6.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z" /><path d="M3.4 9.5h17.2" opacity=".55" /></>,
  'folder-open': <><path d="M3 8V6.5A2 2 0 0 1 5 4.5h3l1.6 1.6H17a2 2 0 0 1 2 2V9" /><path d="M3 9.5h17.2a1 1 0 0 1 .97 1.24l-1.5 6.2A2 2 0 0 1 17.7 18.4H5.2a2 2 0 0 1-1.95-1.56L2.3 10.7A1 1 0 0 1 3.27 9.5Z" /></>,
  file: <><path d="M6.5 3.5h7L18.5 8v12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" /><path d="M13 3.8V8.5h4.6" /></>,
  archive: <><rect x="3.5" y="4" width="17" height="5" rx="1.4" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9" /><path d="M10.5 13h3" /></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17 4.2-4.2a1.5 1.5 0 0 1 2.1 0L15 17" /><path d="m13.5 15.5 2-2a1.5 1.5 0 0 1 2.1 0l1.9 1.9" /></>,
  code: <><path d="m8.5 8-4 4 4 4" /><path d="m15.5 8 4 4-4 4" /><path d="m13.2 5-2.4 14" /></>,
  terminal: <><rect x="3" y="4.5" width="18" height="15" rx="2.2" /><path d="m7.5 10 2.4 2.4-2.4 2.4" /><path d="M12.5 15h4" /></>,
  server: <><rect x="3.5" y="4" width="17" height="6.5" rx="1.8" /><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.8" /><path d="M7 7.2h.01M7 16.7h.01" /></>,
  drive: <><rect x="3" y="5" width="18" height="9.5" rx="2" /><path d="M3 11h18" /><path d="M7 17.5h10" /><path d="M12 14.5v3" /></>,
  star: <path d="m12 3.8 2.6 5.3 5.9.86-4.25 4.14 1 5.9L12 17.2l-5.25 2.8 1-5.9L3.5 9.96l5.9-.86Z" />,
  'chevron-right': <path d="m9.5 6 6 6-6 6" />,
  'chevron-down': <path d="m6 9.5 6 6 6-6" />,
  'chevron-up': <path d="m6 14.5 6-6 6 6" />,
  table: <><rect x="3" y="4.5" width="18" height="15" rx="2" /><path d="M3 9.5h18M3 14.5h18M9 4.5v15M15 4.5v15" /></>,
  braces: <><path d="M8.5 4.5H7a2 2 0 0 0-2 2v3.2c0 1.2-.6 2-1.8 2.3 1.2.3 1.8 1.1 1.8 2.3v3.2a2 2 0 0 0 2 2h1.5" /><path d="M15.5 4.5H17a2 2 0 0 1 2 2v3.2c0 1.2.6 2 1.8 2.3-1.2.3-1.8 1.1-1.8 2.3v3.2a2 2 0 0 1-2 2h-1.5" /></>,
  music: <><path d="M9 18V6.5l10-2V16" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>,
  'layout-dual': <><rect x="3" y="4.5" width="18" height="15" rx="2" /><path d="M12 4.5v15" /></>,
  'layout-single': <rect x="3" y="4.5" width="18" height="15" rx="2" />,
  'layout-both': <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 14.5h18" /><path d="M8 11.5h8" /></>,
  'swap-horizontal': <><path d="M4 8.5h15" /><path d="m15.5 5 3.5 3.5-3.5 3.5" /><path d="M20 15.5H5" /><path d="m8.5 12-3.5 3.5L8.5 19" /></>,
  cube: <><path d="M12 3.2 20 7.6v8.8L12 20.8 4 16.4V7.6Z" /><path d="m4 7.6 8 4.4 8-4.4M12 12v8.8" /></>,
  group: <><rect x="3" y="5" width="8" height="14" rx="1.6" /><rect x="13" y="5" width="8" height="14" rx="1.6" /></>,
  book: <><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" /></>,
  sync: <><path d="M20 7.5A8 8 0 0 0 6.3 5.7L4 8" /><path d="M4 4v4h4" /><path d="M4 16.5a8 8 0 0 0 13.7 1.8L20 16" /><path d="M20 20v-4h-4" /></>,
  shieldkey: <><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6l-7-3Z" /><circle cx="10.5" cy="11" r="1.6" /><path d="m12 12.5 3.5 3.5M14 14l1.2-1.2" /></>,
  'chevron-left': <path d="m14.5 6-6 6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  minus: <path d="M5 12h14" />,
  square: <rect x="5.5" y="5.5" width="13" height="13" rx="1.6" />,
  restore: <><rect x="4" y="7" width="12" height="12" rx="1.6" /><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H17" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.4 6" /><path d="M20 4v7h-7" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.7 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.7h.08A1.7 1.7 0 0 0 10.1 3.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.3 9v.08a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5.9Z" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.7-4.7" /></>,
  upload: <><path d="M12 16V4" /><path d="m7 8.5 5-5 5 5" /><path d="M4 15v4.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V15" /></>,
  download: <><path d="M12 4v12" /><path d="m7 11.5 5 5 5-5" /><path d="M4 15v4.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V15" /></>,
  edit: <><path d="M4 20h4.2l10-10a2.1 2.1 0 0 0 0-3l-1.2-1.2a2.1 2.1 0 0 0-3 0l-10 10V20Z" /><path d="m13.5 6.5 4 4" /></>,
  trash: <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 12.2A1.8 1.8 0 0 0 8.8 21h6.4A1.8 1.8 0 0 0 17 19.2L18 7" /><path d="M9 7V4.8A1.8 1.8 0 0 1 10.8 3h2.4A1.8 1.8 0 0 1 15 4.8V7" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" /></>,
  move: <><path d="M12 3v18" /><path d="m7.5 7.5 4.5-4.5 4.5 4.5" /><path d="m7.5 16.5 4.5 4.5 4.5-4.5" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" /><path d="M12 14.5v2" /></>,
  key: <><circle cx="8" cy="8" r="4" /><path d="m11 11 9 9" /><path d="m16.5 16.5 2-2 2 2-2 2" /></>,
  network: <><rect x="9" y="3" width="6" height="5" rx="1.2" /><rect x="3" y="16" width="6" height="5" rx="1.2" /><rect x="15" y="16" width="6" height="5" rx="1.2" /><path d="M12 8v5M6 16v-3h12v3" /></>,
  sun: <><circle cx="12" cy="12" r="4.2" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5Z" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  'arrow-up': <path d="M12 20V4m0 0-6 6m6-6 6 6" />,
  'arrow-down': <path d="M12 4v16m0 0-6-6m6 6 6-6" />,
  'arrow-left': <path d="M20 12H4m0 0 6-6m-6 6 6 6" />,
  plug: <><path d="M9 3v5M15 3v5" /><path d="M6 8h12v3a6 6 0 0 1-6 6 6 6 0 0 1-6-6V8Z" /><path d="M12 17v4" /></>,
  home: <><path d="m3.5 10.5 8.5-7 8.5 7" /><path d="M6 9.8V20h12V9.8" /><path d="M10 20v-5.5h4V20" /></>,
  'ssh': <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m7 9 3 2.5L7 14" /><path d="M12.5 14H17" /></>,
  dot: <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />,
  warning: <><path d="M10.3 4.3 2.9 17.2A1.8 1.8 0 0 0 4.5 20h15a1.8 1.8 0 0 0 1.6-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4.5M12 17h.01" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.8h.01" /></>,
  filter: <path d="M4 5h16l-6.2 7.4V19l-3.6 2v-8.6L4 5Z" />,
  external: <><path d="M14 4h6v6" /><path d="m20 4-8.5 8.5" /><path d="M18 14v5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V7.5A1.5 1.5 0 0 1 5.5 6H10" /></>,
  save: <><path d="M5 3.5h11L20.5 8v12a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" /><path d="M8 3.8V8h7V3.8" /><path d="M8 20.5V14h8v6.5" /></>,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9.5 4v16" /></>,
  sparkles: <><path d="m12 3 1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9L12 3Z" /><path d="M18.5 15.5 19.4 18l2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9Z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.2l3.4 2" /></>,
  shield: <><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  database: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" /><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>,
  play: <path d="M8 5.5v13l10-6.5-10-6.5Z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  wifi: <><path d="M3.5 9a13 13 0 0 1 17 0" /><path d="M6.5 12.5a8.5 8.5 0 0 1 11 0" /><path d="M9.5 16a4 4 0 0 1 5 0" /><path d="M12 19.5h.01" /></>,
  'more': <><circle cx="5.5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="18.5" cy="12" r="1.3" fill="currentColor" stroke="none" /></>
};

export function Icon({ name, size = 16, className = '', style }: { name: string; size?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={'icon ' + className}
      style={style}
      aria-hidden="true"
    >
      {P[name] || P.file}
    </svg>
  );
}

export function FileIcon({ kind, size = 18 }: { kind: string; size?: number }) {
  const map: Record<string, string> = {
    dir: 'folder', archive: 'archive', image: 'image', video: 'image', audio: 'audio', code: 'code',
    text: 'file', pdf: 'file', doc: 'file', table: 'table', file: 'file'
  };
  const name = kind === 'audio' ? 'play' : map[kind] || 'file';
  return (
    <span className={`file-icon kind-${kind}`}>
      <Icon name={name} size={size} />
    </span>
  );
}
