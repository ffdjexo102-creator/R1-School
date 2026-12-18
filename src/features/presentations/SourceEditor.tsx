// ─── R1 Presentation Studio: source editors ──────────────────────────────────
// Developer-native views of authored HTML/CSS/JS. Markup and styles render
// inline wherever they live (never a frame); behaviour NEVER executes in the
// editor origin — the Run preview mounts the script in a sandboxed,
// same-origin-free iframe (sandbox="allow-scripts" only: opaque origin, no
// tokens, storage or app-DOM access). Applying writes through normal commands:
// sanitized, validated, exactly one undo step.

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { ToolButton } from './editor-ui';
import { ElementView, SlideSourceView } from './ElementView';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '@/lib/presentations/schema';
import { stageCssVars, STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import {
  ERASED_SCENE_ERROR,
  buildCustomCodeSandbox,
  customCodeScope,
  erasedScene,
  extractSemanticIds,
  sanitizeCustomCode,
  sanitizeSlideSource,
  slideSourceScope,
  type CustomCode,
} from '@/lib/presentations/custom-code';

const FIELD_CLASS =
  'w-full rounded-[var(--radius-element,5px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 py-1 font-mono text-[11px] leading-relaxed text-[var(--color-text-primary)]';
const LABEL_CLASS =
  'text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]';

/**
 * Scale that fits the real 1280×720 slide box into the available width — the
 * same fit-the-slide arithmetic the canvas uses, so the preview is a true 16:9
 * reduction of the slide rather than a differently-proportioned mock.
 */
function useFitScale(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(Math.min(1, w / SLIDE_WIDTH));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, scale];
}

/** Minimal safe formatter: trims line ends, collapses blank runs, ends cleanly. */
export function formatSourceText(value: string): string {  const out = String(value ?? '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t\n]+$/g, '');
  return out.length > 0 ? `${out}\n` : '';
}

export function SourceFields({
  idPrefix,
  html,
  css,
  js,
  cssHint,
  onHtml,
  onCss,
  onJs,
}: {
  idPrefix: string;
  html: string;
  css: string;
  js: string;
  cssHint: string;
  onHtml: (v: string) => void;
  onCss: (v: string) => void;
  onJs: (v: string) => void;
}) {
  const htmlId = `${idPrefix}-html`;
  const cssId = `${idPrefix}-css`;
  const jsId = `${idPrefix}-js`;
  return (
    <>
      <label className="flex flex-col gap-1" htmlFor={htmlId}>
        <span className={LABEL_CLASS}>HTML</span>
        <textarea
          id={htmlId}
          name={htmlId}
          value={html}
          rows={7}
          spellCheck={false}
          onChange={(e) => onHtml(e.target.value)}
          className={FIELD_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1" htmlFor={cssId}>
        <span className={LABEL_CLASS}>{cssHint}</span>
        <textarea
          id={cssId}
          name={cssId}
          value={css}
          rows={5}
          spellCheck={false}
          onChange={(e) => onCss(e.target.value)}
          className={FIELD_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1" htmlFor={jsId}>
        <span className={LABEL_CLASS}>JS (sandboxed — no network, storage, eval)</span>
        <textarea
          id={jsId}
          name={jsId}
          value={js}
          rows={5}
          spellCheck={false}
          onChange={(e) => onJs(e.target.value)}
          className={FIELD_CLASS}
        />
      </label>
    </>
  );
}

export function SourceFeedback({
  errors,
  notes,
  appliedText,
}: {
  errors: string[];
  notes: string[];
  appliedText: string | null;
}) {
  return (
    <>
      {errors.length > 0 && (
        <ul className="space-y-0.5 rounded-[5px] border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-2 py-1.5 text-[11px] text-[var(--color-on-error-muted)]">
          {errors.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      )}
      {notes.length > 0 && errors.length === 0 && (
        <p className="text-[11px] text-[var(--color-text-secondary)]">
          Sanitizer: {notes.join(' ')}
        </p>
      )}
      {appliedText && errors.length === 0 && (
        <p className="text-[11px] text-[var(--color-success)]">
          {appliedText}
        </p>
      )}
    </>
  );
}

export function SourceRunPreview({ title, srcDoc }: { title: string; srcDoc: string }) {
  return (
    <div className="overflow-hidden rounded-[5px] border border-[var(--color-border)]">
      <iframe
        title={title}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        style={{ width: '100%', height: 260, border: 0, display: 'block', background: 'white' }}
      />
    </div>
  );
}

export function CodeSourceEditor({
  elementId,
  slideId,
  slideIndex,
  totalSlides,
  slideName,
  initial,
}: {
  elementId: string;
  slideId: string;
  slideIndex: number;
  totalSlides: number;
  slideName: string;
  initial: CustomCode;
}) {
  const { dispatch } = usePresentationStore();
  const [html, setHtml] = useState(initial.html);
  const [css, setCss] = useState(initial.css);
  const [js, setJs] = useState(initial.js);
  const [errors, setErrors] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [applied, setApplied] = useState(false);
  const [running, setRunning] = useState(false);

  const scope = customCodeScope(elementId);
  const dirty =
    html !== initial.html || css !== initial.css || js !== initial.js;

  // Sanitize, then refuse a draft the allowlist emptied: writing that would
  // silently delete the block's markup (the same rule SlideSourceEditor has).
  const prepared = () => {
    const res = sanitizeCustomCode({ html, css, js }, scope);
    if (!res.ok) return { ok: false as const, errors: res.errors };
    if (erasedScene(html, res.value.html)) return { ok: false as const, errors: [ERASED_SCENE_ERROR] };
    return { ok: true as const, value: res.value, notes: res.notes };
  };

  const apply = () => {
    const res = prepared();
    if (!res.ok) {
      setErrors(res.errors);
      setNotes([]);
      setApplied(false);
      return;
    }
    dispatch({
      type: 'set_custom_code',
      label: 'Edit source',
      payload: { slideId, elementId, code: res.value },
    });
    setErrors([]);
    setNotes(res.notes);
    setApplied(true);
  };

  const toggleRun = () => {
    if (!running) {
      // Preview exactly what would be stored — sanitize first so the frame
      // can never run un-sanitized markup, even before Apply.
      const res = prepared();
      if (!res.ok) {
        setErrors(res.errors);
        setNotes([]);
        return;
      }
      setErrors([]);
    }
    setRunning((r) => !r);
  };

  const preview = running
    ? (() => {
        const res = prepared();
        if (!res.ok) return null;
        return buildCustomCodeSandbox({
          code: res.value,
          scope,
          slideIndex,
          total: totalSlides,
          title: slideName,
        });
      })()
    : null;

  const touched = (fn: (v: string) => void) => (v: string) => { fn(v); setApplied(false); };

  return (
    <div className="space-y-1.5">
      <SourceFields
        idPrefix={`r1src-${elementId}`}
        html={html}
        css={css}
        js={js}
        cssHint="CSS (scoped to this block)"
        onHtml={touched(setHtml)}
        onCss={touched(setCss)}
        onJs={touched(setJs)}
      />
      <SourceFeedback errors={errors} notes={notes} appliedText={applied ? 'Applied — one undo step (Ctrl+Z reverts).' : null} />

      <div className="flex items-center gap-1">
        <ToolButton
          label="Apply source"
          size="sm"
          disabled={!dirty}
          onClick={apply}
        />
        <ToolButton
          label={running ? 'Stop' : 'Run'}
          size="sm"
          active={running}
          onClick={toggleRun}
        />
        {dirty && !applied && (
          <span className="text-[11px] text-[var(--color-text-disabled)]">Unsaved edits</span>
        )}
      </div>

      {preview !== null && (
        <SourceRunPreview title={`Sandboxed preview of ${elementId}`} srcDoc={preview} />
      )}
      <p className="text-[11px] leading-snug text-[var(--color-text-disabled)]">
        Scripts run only in the sandboxed preview above — never in the editor.
      </p>
    </div>
  );
}

/**
 * Slide-level source editor (Phase 2 HTML Mode). Edits the slide's canonical
 * scene — the same source the canvas, present mode and export consume — via
 * one atomic `set_slide_source` command: one revision, one undo entry.
 * Mount with key={slide.id} so switching slides swaps drafts cleanly.
 */
export function SlideSourceEditor({ slideId }: { slideId: string }) {
  const { doc, dispatch } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  const slideIndex = Math.max(0, doc.slides.findIndex((s) => s.id === slideId));
  const stored = slide?.source;
  const [baseVersion] = useState(() => stored?.sourceVersion ?? 1);
  const [html, setHtml] = useState(stored?.html ?? '');
  const [css, setCss] = useState(stored?.css ?? '');
  const [js, setJs] = useState(stored?.js ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [running, setRunning] = useState(false);
  const [previewRef, previewScale] = useFitScale();

  if (!slide) return <p className="px-3 py-4 text-sm text-[var(--color-text-secondary)]">No slide selected.</p>;
  const scope = slideSourceScope(slide.id);
  const dirty =
    html !== (stored?.html ?? '') || css !== (stored?.css ?? '') || js !== (stored?.js ?? '');

  // Sanitize, then refuse a draft the allowlist emptied: writing that would
  // store an empty scene (or drop the layer) and erase the slide's content.
  // One helper so Validate, Apply, Run and both previews can never disagree.
  const prepared = () => {
    const res = sanitizeSlideSource({ html, css, js }, scope);
    if (!res.ok) return { ok: false as const, errors: res.errors };
    if (erasedScene(html, res.value.html)) return { ok: false as const, errors: [ERASED_SCENE_ERROR] };
    return { ok: true as const, value: res.value, notes: res.notes };
  };

  const validate = () => {
    const res = prepared();
    if (!res.ok) {
      setErrors(res.errors);
      setNotes([]);
      setReport(null);
      return;
    }
    const ids = extractSemanticIds(res.value.html, 20);
    const bytes = res.value.html.length + res.value.css.length + res.value.js.length;
    setErrors([]);
    setNotes(res.notes);
    setReport(
      `Valid — ${bytes} bytes, revision ${stored?.sourceVersion ?? 1}` +
      (ids.length > 0 ? `, semantic ids: ${ids.join(', ')}` : ', no semantic ids yet (add data-r1-id="title-main")'),
    );
  };

  const format = () => {
    setHtml(formatSourceText(html));
    setCss(formatSourceText(css));
    setJs(formatSourceText(js));
    setApplied(false);
  };

  const reset = () => {
    setHtml(stored?.html ?? '');
    setCss(stored?.css ?? '');
    setJs(stored?.js ?? '');
    setErrors([]);
    setNotes([]);
    setReport(null);
    setApplied(false);
  };

  const apply = () => {
    // Conflict check first: someone (AI, another tab) committed since this
    // draft opened. Never silently overwrite their revision.
    const live = doc.slides.find((s) => s.id === slideId)?.source;
    const liveVersion = live?.sourceVersion ?? 1;
    if (liveVersion !== baseVersion) {
      setErrors([
        `Source changed underneath you (revision ${baseVersion} → ${liveVersion}). Reset to load the latest, then re-apply your edit.`,
      ]);
      setNotes([]);
      setApplied(false);
      return;
    }
    const res = prepared();
    if (!res.ok) {
      setErrors(res.errors);
      setNotes([]);
      setApplied(false);
      return;
    }
    dispatch({
      type: 'set_slide_source',
      label: 'Edit slide source',
      payload: { slideId, source: res.value, expectedSourceVersion: baseVersion },
    });
    const sameAsLive =
      live?.html === res.value.html && live?.css === res.value.css && live?.js === res.value.js;
    setErrors([]);
    setNotes(res.notes);
    setReport(
      sameAsLive
        ? `No canonical change — still revision ${liveVersion}.`
        : `Applied as revision ${liveVersion + 1} — one undo step (Ctrl+Z reverts).`,
    );
    setApplied(true);
  };

  const toggleRun = () => {
    if (!running) {
      const res = prepared();
      if (!res.ok) {
        setErrors(res.errors);
        setNotes([]);
        return;
      }
      setErrors([]);
    }
    setRunning((r) => !r);
  };

  const preview = running
    ? (() => {
        const res = prepared();
        if (!res.ok) return null;
        return buildCustomCodeSandbox({
          code: res.value,
          scope,
          slideIndex,
          total: doc.slides.length,
          title: slide.name || '(untitled)',
        });
      })()
    : null;

  const touched = (fn: (v: string) => void) => (v: string) => { fn(v); setApplied(false); setReport(null); };

  // Live preview of the DRAFT, not of what is committed: sanitized exactly the
  // way Apply would store it, then drawn by the same renderer the canvas uses.
  // So what you see while typing is what the slide becomes — one renderer, one
  // artifact, no second preview implementation to drift.
  const draftPreview = (() => {
    const res = prepared();
    if (!res.ok) return null;
    return { html: res.value.html, css: res.value.css, js: res.value.js };
  })();

  return (
    <div className="space-y-1.5">
      <SourceFields
        idPrefix={`r1ss-${slide.id}`}
        html={html}
        css={css}
        js={js}
        cssHint="CSS (scoped to this slide)"
        onHtml={touched(setHtml)}
        onCss={touched(setCss)}
        onJs={touched(setJs)}
      />
      <SourceFeedback errors={errors} notes={notes} appliedText={report} />

      <div className="flex flex-wrap items-center gap-1">
        <ToolButton label="Apply" size="sm" disabled={!dirty} onClick={apply} />
        <ToolButton label={running ? 'Stop' : 'Run'} size="sm" active={running} onClick={toggleRun} />
        <ToolButton label="Validate" size="sm" onClick={validate} />
        <ToolButton label="Format" size="sm" onClick={format} />
        {dirty && (
          <ToolButton label="Reset" size="sm" onClick={reset} />
        )}
        {dirty && !applied && (
          <span className="text-[11px] text-[var(--color-text-disabled)]">Unsaved edits · rev {stored?.sourceVersion ?? 1}</span>
        )}
      </div>

      {draftPreview && (
        <div className="overflow-hidden rounded-[var(--radius-element,8px)] border border-[var(--color-border)]" data-testid="slide-source-live-preview">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-2 py-1 text-[10px] uppercase tracking-wider text-[var(--color-text-disabled)]">
            <span>Live preview</span>
            <span>{dirty ? 'unsaved draft' : `rev ${stored?.sourceVersion ?? 1}`}</span>
          </div>
          <div ref={previewRef} className="relative w-full bg-white" style={{ aspectRatio: '16 / 9' }}>
            {/* The slide box at 1280×720, reduced — the same layering the canvas
                draws: background → source scene → native elements. */}
            <div
              className={STAGE_BASELINE_CLASS}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: SLIDE_WIDTH,
                height: SLIDE_HEIGHT,
                transform: `scale(${previewScale})`,
                transformOrigin: 'top left',
                overflow: 'hidden',
                ...stageCssVars(doc.theme),
              }}
            >
              <style>{STAGE_BASELINE_CSS}</style>
              <SlideSourceView slide={{ ...slide, source: { ...draftPreview, sourceVersion: stored?.sourceVersion ?? 1 } }} />
              {slide.elements
                .filter((el) => !el.hidden)
                .sort((a, b) => a.layerIndex - b.layerIndex)
                .map((el) => (
                  <div
                    key={el.id}
                    style={{
                      position: 'absolute',
                      left: el.x,
                      top: el.y,
                      width: el.w,
                      height: el.h,
                      transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                      zIndex: el.layerIndex + 1,
                    }}
                  >
                    <ElementView el={el} />
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {preview !== null && (
        <SourceRunPreview title={`Sandboxed preview of slide ${slideIndex + 1}`} srcDoc={preview} />
      )}
      <p className="text-[11px] leading-snug text-[var(--color-text-disabled)]">
        This is the slide&apos;s canonical scene — the canvas, present mode and export render this source.
        The preview above is the draft as it will be stored; scripts run only in the sandboxed preview.
      </p>
    </div>
  );
}
