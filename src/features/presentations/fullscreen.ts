// R1 Presentation Studio: fullscreen helper ��������������������������
// Browsers only allow requestFullscreen() from inside a user gesture, so the
// call must happen synchronously in a click handler - never in an effect.
//
// Failure is expected and harmless (some browsers and embedded contexts
// refuse it), so it is swallowed and the presentation simply runs windowed.

export function requestFullscreenBestEffort(target?: HTMLElement | null): void {
  try {
    const el = target ?? document.documentElement;
    if (!el || document.fullscreenElement) return;
    const result = el.requestFullscreen?.();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* fullscreen refused: present windowed */
  }
}

/** Leave fullscreen if the document is in it. Never throws. */
export function exitFullscreenBestEffort(): void {
  try {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch?.(() => {});
  } catch {
    /* ignored */
  }
}
