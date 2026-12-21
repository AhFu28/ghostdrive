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
      await kv.put('cid-a', { keyId: 'k', sealed: 's1' });
      await kv.put('cid-a', { keyId: 'k', sealed: 's2' });
      /* values below covers the overwrite */
      expect(await kv.values()).toEqual([{ keyId: 'k', sealed: 's2' }]);
      expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('values ignores a leftover temp file from a crashed write', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vaultkv-'));
    try {
      const kv = new FsVaultKV(dir);
      await kv.put('cid-a', { keyId: 'k', sealed: 's1' });
      await writeFile(join(dir, 'stale.tmp'), JSON.stringify({ keyId: 'g', sealed: 'x' }));
      expect(await kv.values()).toEqual([{ keyId: 'k', sealed: 's1' }]);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
