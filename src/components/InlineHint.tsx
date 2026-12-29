import React, { useEffect, useRef, useState } from 'react';

/** Экранные координаты каретки xterm (в координатах окна) — для поповеров у каретки. */
export function termCursorPoint(host: HTMLElement | null, term: any): { x: number; y: number; w: number; h: number } | null {
  if (!host || !term) return null;
  const screen = host.querySelector('.xterm-screen') as HTMLElement | null;
  const srect = (screen || host).getBoundingClientRect();
  const cols = term.cols || 80;
  const rows = term.rows || 24;
  const cw = srect.width / cols;
  const ch = srect.height / rows;
  const buf = term.buffer?.active;
  if (!buf) return null;
  // cursorY в xterm.js уже относительно видимой области (0..rows-1); viewportY — это
  // смещение прокрутки всего буфера. Вычитать viewportY нельзя: при наличии scrollback
  // получалось отрицательное значение и подсказка прилипала к верху терминала.
  if (buf.viewportY !== buf.baseY) return null; // каретка вне видимой области (пользователь прокрутил вверх)
  const cx = buf.cursorX ?? 0;
  const cy = buf.cursorY ?? 0;
  if (cy < 0 || cy >= rows) return null;
  return { x: srect.left + cx * cw, y: srect.top + cy * ch, w: cw, h: ch };
}

/**
 * Серое zsh-подсказка-продолжение сразу после каретки.
 * Позиционируется по реальной каретке xterm, поэтому следует за переносом строки,
 * скроллом и изменением размера окна.
 */
export function InlineHint({
  hostRef,
  baseRef,
  termRef,
  text,
  theme,
  fontSize,
  fontFamily
}: {
  hostRef: React.RefObject<HTMLDivElement | null>;
  baseRef?: React.RefObject<HTMLDivElement | null>;
  termRef: React.RefObject<any>;
  text: string;
  theme: 'dark' | 'light';
  fontSize: number;
  fontFamily: string;
}) {
  const [pos, setPos] = useState<{ left: number; top: number; maxW: number; cellH: number } | null>(null);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (!text) { setPos(null); return; }
    let raf = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      const host = hostRef.current;
      const term = termRef.current;
      if (host && term) {
        const p = termCursorPoint(host, term);
        if (p) {
          const baseEl = baseRef?.current || host;
          const hr = baseEl.getBoundingClientRect();
          const left = Math.max(0, p.x - hr.left);
          const top = Math.max(0, p.y - hr.top);
          const maxW = Math.max(0, hr.width - left - 4);
          setPos((prev) => {
            if (prev && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.maxW - maxW) < 0.5 && Math.abs(prev.cellH - p.h) < 0.5) return prev;
            return { left, top, maxW, cellH: p.h };
          });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { stopped = true; cancelAnimationFrame(raf); };
  }, [text, hostRef, baseRef, termRef]);

  if (!text || !pos) return null;
  return (
    <div
      className={'term-ghost ' + theme}
      aria-hidden="true"
      style={{
        left: pos.left,
        top: pos.top,
        maxWidth: pos.maxW,
        height: pos.cellH,
        lineHeight: pos.cellH + 'px',
        fontSize,
        fontFamily
      }}
    >
      {text}
    </div>
  );
}

/** Позиция поповера подсказок рядом с кареткой (не уезжает к верху терминала). */
export function useCaretPopup(
  hostRef: React.RefObject<HTMLDivElement | null>,
  termRef: React.RefObject<any>,
  open: boolean
): { left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null {
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  useEffect(() => {
    if (!open) { setPos(null); return; }
    let raf = 0;
    const tick = () => {
      const p = termCursorPoint(hostRef.current, termRef.current);
      if (p) {
        const vw = window.innerWidth, vh = window.innerHeight;
        const hostEl = hostRef.current;
        const box = (hostEl && (hostEl.closest('.term-main') as HTMLElement || hostEl).getBoundingClientRect()) || { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
        const width = Math.max(220, Math.min(560, Math.max(220, box.width - 12)));
        const minLeft = Math.max(4, box.left + 4);
        const maxLeft = Math.max(minLeft, Math.min(vw - width - 8, box.right - width - 4));
        const left = Math.max(minLeft, Math.min(p.x - 6, maxLeft));
        const above = p.y - box.top - 6;
        const below = box.bottom - (p.y + p.h) - 6;
        const placeBelow = above < 120 && below > above;
        const maxHeight = Math.max(80, Math.min(260, placeBelow ? below : above));
        setPos((prev) => {
          const next = placeBelow
            ? { left, top: Math.min(vh - 80, p.y + p.h + 4), width, maxHeight }
            : { left, bottom: Math.max(4, vh - p.y + 4), width, maxHeight };
          if (prev && Math.abs(prev.left - next.left) < 0.5 && prev.width === next.width && prev.maxHeight === next.maxHeight &&
              (prev.top === next.top) && (prev.bottom === next.bottom)) return prev;
          return next;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, hostRef, termRef]);
  return pos;
}
