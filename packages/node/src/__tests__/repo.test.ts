import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { initRepo, openRepo, setConfig } from '../repo.js';

describe('config writes', () => {
  it('setConfig twice leaves the last value readable by openRepo and no temp files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ghostdrive-repo-'));
    try {
      const repo = await initRepo(dir, { name: 'first' });
      await setConfig(repo, { name: 'second' });
      await setConfig(repo, { name: 'third' });
      const reopened = await openRepo(dir);
      expect(reopened.config.name).toBe('third');
      const names = await readdir(dir);
      expect(names.filter((n) => n.endsWith('.tmp'))).toEqual([]);
      if (process.platform !== 'win32') {
        expect((await stat(join(dir, 'config.json'))).mode & 0o777).toBe(0o600);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
