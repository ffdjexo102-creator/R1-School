import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The workspace reorganization moved properties to a collapsible top bar and
// required that no user-facing Export action survives anywhere in the editor.
// Autosave, persistence, version history and `.r1presentation` document
// portability are internal workflows and must remain.

const SRC = readFileSync('src/features/presentations/Studio.tsx', 'utf8');

describe('no user-facing export action in the editor', () => {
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

  it('places the three workspace regions left / canvas / right', () => {
    const left = SRC.indexOf('data-testid="workspace-left"');
    const canvas = SRC.indexOf('data-testid="workspace-canvas"');
    const agent = SRC.indexOf('data-testid="workspace-agent"');
    expect(left).toBeGreaterThan(-1);
    expect(canvas).toBeGreaterThan(left);
    expect(agent).toBeGreaterThan(canvas);
    // The agent region renders the agent, not the properties panel.
    expect(SRC).toMatch(/data-testid="workspace-agent"[\s\S]{0,400}<AgentPanel \/>/);
  });

  it('renders properties in a collapsible top bar, not a permanent right panel', () => {
    expect(SRC).toContain('data-testid="properties-toggle"');
    expect(SRC).toContain('aria-controls="studio-properties"');
    expect(SRC).toMatch(/propertiesOpen && \([\s\S]{0,600}<PropertiesBar \/>/);
    expect(SRC).not.toMatch(/rightTab/);
  });
});
