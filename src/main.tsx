import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// prettier/standalone expects a Node-ish `process`; give it a minimal shim in the renderer
if (!(window as any).process) {
  (window as any).process = {
    env: { NODE_ENV: 'production' },
    browser: true,
    platform: 'browser',
    versions: {},
    cwd: () => '/',
    nextTick: (fn: any, ...args: any[]) => Promise.resolve().then(() => fn(...args))
  };
}

createRoot(document.getElementById('root') as HTMLElement).render(<App />);
