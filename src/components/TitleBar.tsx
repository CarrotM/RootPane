import React from 'react';
import { Icon } from '../lib/icons';

export function TitleBar({
  theme,
  onToggleTheme,
  onToggleSidebar,
  onSettings,
  onNetwork,
  onSearch,
  connLabel,
  onMinimize,
  onMaximize,
  onCloseClosed,
  maximized
}: {
  theme: 'dark' | 'light';
  onToggleTheme?: () => void;
  onToggleSidebar: () => void;
  onSettings: () => void;
  onNetwork: () => void;
  onSearch: () => void;
  connLabel?: string;
  onMinimize: () => void;
  onMaximize: () => void;
  onCloseClosed: () => void;
  maximized: boolean;
}) {
  return (
    <div className="titlebar">
      <button data-hotkey="title.sidebar" className="icon-btn" title="Боковая панель (Ctrl+B)" onClick={onToggleSidebar}>
        <Icon name="sidebar" size={15} />
      </button>
      <div className="brand">
        <span className="mark" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="3.2" />
            <path d="M12 4v16" strokeOpacity=".65" />
            <path d="m7 9.2 2.4 2.4L7 14" />
          </svg>
        </span>
        <span>RootPane</span>
        <span className="sub">file manager</span>
      </div>
      {connLabel && (
        <div className="chip" title="Активное подключение">
          <span className="dot" />
          {connLabel}
        </div>
      )}
      <div className="spacer" />
      <div className="actions">
        <button data-hotkey="title.search" className="icon-btn" title="Поиск (Alt+F7)" onClick={onSearch}>
          <Icon name="search" size={15} />
        </button>
        <button data-hotkey="title.network" className="icon-btn" title="Сетевые диски" onClick={onNetwork}>
          <Icon name="network" size={15} />
        </button>
        <button data-hotkey="title.settings" className="icon-btn" title="Настройки (Ctrl+,)" onClick={onSettings}>
          <Icon name="settings" size={15} />
        </button>
      </div>
      <div className="win-controls">
        <button data-hotkey="win.minimize" onClick={onMinimize} title="Свернуть"><Icon name="minus" size={14} /></button>
        <button data-hotkey="win.maximize" onClick={onMaximize} title={maximized ? 'Восстановить' : 'Развернуть'}>
          <Icon name={maximized ? 'restore' : 'square'} size={13} />
        </button>
        <button data-hotkey="win.close" className="close" onClick={onCloseClosed} title="Закрыть"><Icon name="x" size={14} /></button>
      </div>
    </div>
  );
}
