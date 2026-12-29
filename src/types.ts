export type Entry = {
  name: string;
  uri: string;
  path?: string;
  isDir: boolean;
  isLink?: boolean;
  size: number;
  mtime: number;
  hidden?: boolean;
  archive?: boolean;
  ext?: string;
  mode?: number;
  encrypted?: boolean;
  synthetic?: boolean;
};

export type Template = { id: string; name: string; command: string; autoSend?: boolean; hotkey?: string; group?: string; emoji?: string };

export type Bookmark = {
  groupId?: string;
  id: string;
  name: string;
  kind: 'local' | 'sftp' | 'group';
  uri?: string;
  connId?: string;
  path?: string;
  color?: string;
  emoji?: string;
  panes?: { kind: 'local' | 'sftp'; uri?: string; connId?: string; path?: string }[] | null;
  createdAt?: number;
};

export type SortKey = 'name' | 'size' | 'mtime' | 'ext';

export type TabState = {
  id: string;
  uri: string;
  label: string;
  kind: 'local' | 'sftp' | 'arc' | 'chooser';
  entries: Entry[];
  resolvedUri?: string;
  loading: boolean;
  error: string | null;
  cursor: number;
  selected: string[];
  sortBy: SortKey;
  sortDir: 'asc' | 'desc';
  filter: string;
  history: string[];
  hIdx: number;
  sessionId?: string;
  connId?: string;
  connName?: string;
  homePath?: string;
  anchor?: number;
  sudo?: boolean;
};

export type PaneState = {
  id: 'left' | 'right';
  tabs: TabState[];
  activeId: string;
};

export type ConnectionFavorite = { id: string; name: string; path: string };

export type Connection = {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  auth: 'key' | 'password' | 'agent';
  keyPath?: string;
  passphrase?: string;
  password?: string;
  agent?: boolean;
  configAlias?: string;
  useConfigHost?: boolean;
  defaultPath?: string;
  color?: string;
  templates: Template[];
  localTemplates?: Template[];
  templateGroupColors?: Record<string, string>;
  proxyJump?: string;
  sudoPassword?: string;
  groupId?: string;
  favorites?: ConnectionFavorite[];
};

export type Settings = {
  theme: 'dark' | 'light' | 'system';
  accent: string;
  ui: {
    collapsedGroups?: string[];
    collapsedBookmarkGroups?: string[];
    collapsedConnGroups?: string[];
    sessionsCollapsed?: boolean;
    showHidden: boolean;
    dirsFirst: boolean;
    sortBy: SortKey;
    sortDir: 'asc' | 'desc';
    fontSize: number;
    rowHeight: number;
    showIcons: boolean;
    confirmDelete: boolean;
    useTrash: boolean;
    splitRatio: number;
    showSidebar: boolean;
    terminalHeight: number;
    dateFormat: 'short' | 'long' | 'iso';
    layout: 'dual' | 'single';
    restoreTabs: boolean;
    sidebarWidth: number;
    viewMode?: 'both' | 'terminal' | 'files';
    viewModes?: ('both' | 'terminal' | 'files')[];
    collapsedSections?: string[];
    quickPanelOpen?: boolean;
  };
  editor: { fontSize: number; wordWrap: boolean; tabSize: number; autoSave: boolean; maxSizeMb: number };
  terminal: { fontSize: number; fontFamily: string; cursorBlink: boolean; restore?: boolean; sessions?: any[] };
  sync: { folder: string };
  viewer: { pageSizeKb: number; csvHeader: boolean; csvDelimiter: string };
  external?: { enabled: boolean; command: string; extensions: string; rules?: { id?: string; extensions: string; command: string }[] };
  syncthing: { enabled: boolean; url: string; apiKey: string; refreshSec: number };
  updates?: { enabled: boolean; checkOnStart: boolean };
  connections: Connection[];
  templates: Template[];
  localTemplates?: Template[];
  templateGroupColors?: Record<string, string>;
  keys: Record<string, string>;
  bookmarks: Bookmark[];
  connectionGroups?: { id: string; name: string; color?: string; parentId?: string }[];
  bookmarkGroups?: { id: string; name: string; color?: string; parentId?: string }[];
  lastTabs: { left: any[]; right: any[] };
  knownHostsPolicy: string;
  [k: string]: any;
};

export type AppInfo = {
  version: string;
  electron: string;
  node: string;
  platform: string;
  supports?: {
    platform: string;
    platformName: string;
    powershell: boolean;
    posix: boolean;
    netDrive: boolean;
    chmodLocal: boolean;
    chownLocal: boolean;
    shellName: string;
    sevenZip: string | null;
    trash: boolean;
  };
  home: string;
  dataDir: string;
  userData: string;
  special: Record<string, string>;
};

export type DriveInfo = { letter: string; path: string; label: string; total: number; free: number; kind: string };
