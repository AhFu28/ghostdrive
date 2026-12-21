import { describe, it, expect } from 'vitest';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsVaultKV } from '../repo.js';
describe('FsVaultKV.put', () => {
  it('overwrites an entry and leaves no temp file behind', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vaultkv-'));
    try {
      const kv = new FsVaultKV(dir);
      await kv.put('cid-a', { name: 'a.txt', v: 1 });
      await kv.put('cid-a', { name: 'a.txt', v: 2 });
      expect(await kv.get('cid-a')).toEqual({ name: 'a.txt', v: 2 });
      expect(await kv.values()).toEqual([{ name: 'a.txt', v: 2 }]);
      expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('values ignores a leftover temp file from a crashed write', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vaultkv-'));
    try {
      const kv = new FsVaultKV(dir);
      await kv.put('cid-a', { name: 'a.txt' });
      await writeFile(join(dir, 'stale.tmp'), JSON.stringify({ name: 'ghost.txt' }));
      expect(await kv.values()).toEqual([{ name: 'a.txt' }]);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
