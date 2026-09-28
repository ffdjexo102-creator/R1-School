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
    // The dock is a grid column whose width collapses — never a row height.
    expect(SRC).toContain("style={{ width: dockOpen ? dockWidth : 0 }}");
    expect(SRC).toMatch(/gridTemplateColumns: dockOpen \? 'minmax\(0,1fr\) auto' : 'minmax\(0,1fr\) 0'/);
  });

  it('exposes presentation mode from the editor chrome', () => {
    expect(SRC).toContain('<PresentationMode onExit=');
    expect(SRC).toContain('onPresent={');
    expect(SRC).toContain('setPresenting(true)');
    expect(SRC).toMatch(/label="Present"/);
  });
});
