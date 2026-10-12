'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { isMotionReduced } from './pointer-motion';

/**
 * Words are only pre-hidden when a reveal will actually play for them:
 * the desktop virtual stage (≥768px) with motion enabled. On the mobile
 * flow stage the section choreography never fires, so words must start
 * visible — otherwise a phone would show an empty headline.
 */
function desktopStage(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
}

/**
 * Splits its text into individually masked words (`mask-line` / `mask-word`
 * spans) so a parent timeline can reveal the headline word-by-word — the
 * premium "text rises through a window" effect used on award-style sites.
 *
 * Element children (e.g. a gradient span) are kept as ONE unit so their
 * styling is never broken. Words are pre-hidden inline (transform only —
 * no blur, fully composited) unless reduced motion is requested.
 * Runs in a layout effect so nothing ever flashes on first paint.
 */
export default function MaskText({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.dataset.maskReady === 'true') return;
    el.dataset.maskReady = 'true';

    const words: HTMLElement[] = [];
    const wrapUnit = (node: Node) => {
      const line = document.createElement('span');
      line.className = 'mask-line';
      const word = document.createElement('span');
      word.className = 'mask-word';
      line.appendChild(word);
      node.parentNode?.insertBefore(line, node);
      word.appendChild(node);
      words.push(word);
    };

    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        (node.textContent ?? '').split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(' '));
            return;
          }
          const line = document.createElement('span');
          line.className = 'mask-line';
          const word = document.createElement('span');
          word.className = 'mask-word';
          word.textContent = part;
          line.appendChild(word);
          frag.appendChild(line);
          words.push(word);
        });
        (node.parentNode as Node).replaceChild(frag, node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        wrapUnit(node);
      }
    };

    Array.from(el.childNodes).forEach(walk);

    if (!isMotionReduced() && desktopStage()) {
      words.forEach((w) => {
        w.style.transform = 'translateY(118%) rotate(4deg)';
      });
    }
  }, []);

  return (
    <span ref={ref} className={className}>
      {children}
    </span>
  );
}