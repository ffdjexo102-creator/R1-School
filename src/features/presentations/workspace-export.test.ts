import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The workspace is a three-region editor: filmstrip │ canvas │ dock. The dock
// holds Properties and the Agent side by side as tabs, and its visibility is a
// COLUMN width, so toggling it can never push the canvas down.
//
// What must NOT come back: a user-facing Export/print action, and a properties
// ribbon that reflows the editor. Autosave, persistence, version history and
// `.r1presentation` portability are internal workflows and must remain.

const SRC = readFileSync('src/features/presentations/Studio.tsx', 'utf8');
const PHONE_LAYER = readFileSync('src/features/presentations/studio-mobile.css', 'utf8');

describe('editor workspace architecture', () => {
  it('has no Export or print/pdf control in the editor shell', () => {
    expect(SRC).not.toMatch(/Export HTML|Print \/ PDF|Exporting…|doExport|doPrint/);
    expect(SRC).not.toMatch(/api\/presentations\/\$\{presentationId\}\/export/);
  });

  it('keeps the non-export document workflows intact', () => {
    expect(SRC).toContain('saveNow');
    expect(SRC).toContain('snapshotVersion');
    expect(SRC).toContain('VersionHistory');
    expect(SRC).toContain('portableFilename');
    expect(SRC).toContain('loadPortableFile');
  });

  it('places the three workspace regions left / canvas / dock, in that order', () => {
    const left = SRC.indexOf('data-testid="workspace-left"');
    const canvas = SRC.indexOf('data-testid="workspace-canvas"');
    const dock = SRC.indexOf('data-testid="workspace-dock"');
    expect(left).toBeGreaterThan(-1);
    expect(canvas).toBeGreaterThan(left);
    expect(dock).toBeGreaterThan(canvas);
  });

  it('docks Properties and the Agent in the right region, not a top ribbon', () => {
    expect(SRC).toContain('<PropertiesBar />');
    expect(SRC).toMatch(/<AgentPanel \/>/);
    // Properties is docked beside the canvas, never between the toolbar and
    // the canvas: no properties bar may be rendered as a sibling row.
    expect(SRC).not.toMatch(/id="studio-properties"/);
    expect(SRC).not.toMatch(/propertiesOpen && \(\s*<div[^>]*PropertiesBar/);
  });

  it('keeps the shell geometry stable: fixed rows, dock toggles width only', () => {
    // Three fixed rows, the third one taking the remaining height.
    expect(SRC).toContain('grid-rows-[auto_auto_minmax(0,1fr)]');

    // The dock is a grid COLUMN whose width collapses — never a row height.
    // The geometry lives in studio-mobile.css rather than inline styles
    // because an inline style always beats a class, so it could not carry the
    // phone media query; the invariant is asserted there.
    expect(SRC).toContain('r1-studio-workspace');
    expect(SRC).toContain('r1-studio-dock');
    expect(SRC).toContain("['--r1-dock-w' as string]");
    expect(PHONE_LAYER).toContain("grid-template-columns: minmax(0, 1fr) auto");
    expect(PHONE_LAYER).toContain("grid-template-columns: minmax(0, 1fr) 0");
    expect(PHONE_LAYER).toContain('minmax(148px, 182px) minmax(0, 1fr)');
  });

  it('re-flows the same nodes on a phone instead of re-mounting them', () => {
    // The filmstrip and the dock are overlays below `md`, not new components:
    // they must leave the grid, never be duplicated into a second copy.
    expect(SRC).toContain('max-md:absolute');
    expect(SRC).toContain('max-md:fixed');
    expect(SRC).not.toMatch(/<SlideNavigator\b[^>]*\/>[\s\S]{0,400}<SlideNavigator/);
    // The phone layer collapses both grids to a single column so the canvas
    // is never squeezed to zero width by two fixed columns.
    expect(PHONE_LAYER).toMatch(
      /@media \(max-width: 767\.98px\)[\s\S]*?\.r1-studio-workspace,[\s\S]*?grid-template-columns: minmax\(0, 1fr\);/,
    );
  });

  it('exposes presentation mode from the editor chrome', () => {
    expect(SRC).toContain('<PresentationMode onExit=');
    expect(SRC).toContain('onPresent={');
    expect(SRC).toContain('setPresenting(true)');
    expect(SRC).toMatch(/label="Present"/);
  });

  it('hides the floating editor affordances while presenting', () => {
    // The presenter overlay is full-screen and owns the viewport. A fixed pill
    // has nowhere useful to sit: on a phone it landed on the presenter's own
    // "Snap guides" control. Both floating affordances must be gated on
    // `presenting` so the presenter sees only presenter controls.
    expect(SRC).toMatch(/!presenting && !dockOpen && !shared && dockTab === 'agent' && \(\s*<MinimizedAgent/);
    expect(SRC).toMatch(/!presenting && !dockOpen && \(shared \|\| dockTab !== 'agent'\)/);
  });

  it('keeps the JSX free of stray text nodes inside grid containers', () => {
    // A text run inside a grid container is wrapped in an anonymous grid item,
    // which silently consumes a row and pushed the canvas into an implicit
    // track (96px tall). A mangled JSX comment (`// ...` left where
    // `{/* ... */}` should be) is exactly how that happens, so pin the region
    // between the shell's opening tag and its first element child: only
    // comments and whitespace may live there.
    const anchor = SRC.indexOf('data-testid="studio-shell"');
    expect(anchor).toBeGreaterThan(-1);
    const tagEnd = SRC.indexOf('>', anchor);
    const firstChild = SRC.indexOf('<header', tagEnd);
    expect(firstChild).toBeGreaterThan(tagEnd);

    // Strip whole JSX comment CONTAINERS (`{/* ... */}`) — removing only the
    // inner `/* */` would leave their braces behind and read as text.
    const between = SRC.slice(tagEnd + 1, firstChild);
    expect(between.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')).toMatch(/^\s*$/);
  });
});
