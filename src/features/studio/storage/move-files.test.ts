import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryFileRepository } from './memory-repository';

let repo: MemoryFileRepository;
const PID = 'proj-1';

describe('MemoryFileRepository.moveFiles', () => {
  beforeEach(() => {
    repo = new MemoryFileRepository();
    repo.seed(PID, {
      'index.html': '<html></html>',
      'src/App.jsx': 'export default App;',
      'src/components/Header.jsx': 'export const Header = 1;',
      'src/utils.js': '// utils',
      'src/.keep': '',
      'public/.keep': '',
    });
  });

  it('moves a file into another folder', async () => {
    const result = await repo.moveFiles(PID, [{ from: 'index.html', to: 'public/index.html' }]);
    expect(result.ok).toBe(true);
    expect(await repo.readFile(PID, 'public/index.html')).not.toBeNull();
    expect(await repo.readFile(PID, 'index.html')).toBeNull();
  });

  it('moves an entire folder atomically (marker + descendants)', async () => {
    const result = await repo.moveFiles(PID, [
      { from: 'src/.keep', to: 'public/src/.keep' },
      { from: 'src/App.jsx', to: 'public/src/App.jsx' },
      { from: 'src/components/Header.jsx', to: 'public/src/components/Header.jsx' },
      { from: 'src/utils.js', to: 'public/src/utils.js' },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.moved).toBe(4);
    for (const p of ['src/App.jsx', 'src/utils.js', 'src/components/Header.jsx']) {
      expect(await repo.readFile(PID, p)).toBeNull();
    }
    expect((await repo.readFile(PID, 'public/src/App.jsx'))?.content).toBe('export default App;');
  });

  it('preserves file content through a move', async () => {
    await repo.moveFiles(PID, [{ from: 'src/utils.js', to: 'lib/utils.js' }]);
    expect((await repo.readFile(PID, 'lib/utils.js'))?.content).toBe('// utils');
  });

  it('rejects the whole batch when any target collides', async () => {
    // Seed a collision at the second destination.
    repo.seed(PID, { 'out/conflict.txt': 'x' });
    const result = await repo.moveFiles(PID, [
      { from: 'index.html', to: 'out/index.html' },
      { from: 'src/utils.js', to: 'out/conflict.txt' },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('exists');
    // Nothing moved — atomicity.
    expect(await repo.readFile(PID, 'index.html')).not.toBeNull();
    expect(await repo.readFile(PID, 'src/utils.js')).not.toBeNull();
  });

  it('rejects the whole batch when any source is missing', async () => {
    const result = await repo.moveFiles(PID, [
      { from: 'nope/missing.js', to: 'dest.js' },
      { from: 'index.html', to: 'moved.html' },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('not-found');
    expect(await repo.readFile(PID, 'index.html')).not.toBeNull();
  });

  it('blocks path traversal in sources and destinations', async () => {
    const up = await repo.moveFiles(PID, [{ from: '../../etc/passwd', to: 'x' }]);
    expect(up.ok).toBe(false);
    const down = await repo.moveFiles(PID, [{ from: 'index.html', to: '../escape' }]);
    expect(down.ok).toBe(false);
  });

  it('treats identical source/target as a no-op', async () => {
    const result = await repo.moveFiles(PID, [{ from: 'index.html', to: 'index.html' }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.moved).toBe(0);
    expect(await repo.readFile(PID, 'index.html')).not.toBeNull();
  });

  it('is isolated per project', async () => {
    repo.seed('proj-2', { 'other.txt': 'hi' });
    const result = await repo.moveFiles(PID, [{ from: 'index.html', to: '../proj-2/index.html' }]);
    expect(result.ok).toBe(false);
    expect((await repo.listFiles('proj-2')).map((f) => f.path)).toEqual(['other.txt']);
  });

  it('bumps the revision on successful moves', async () => {
    const before = repo.revision;
    await repo.moveFiles(PID, [{ from: 'index.html', to: 'public/index.html' }]);
    expect(repo.revision).toBeGreaterThan(before);
  });
});
