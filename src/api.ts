declare global {
  interface Window {
    api: any;
  }
}

export const api = window.api;

export function errText(e: any): string {
  if (!e) return 'Неизвестная ошибка';
  if (typeof e === 'string') return e;
  return e.message || String(e);
}
