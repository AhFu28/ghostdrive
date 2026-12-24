import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FsVaultKV } from '../repo.js';

describe('FsVaultKV.values', () => {
  it('returns every valid entry and skips a corrupt file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ghostdrive-vault-'));
    try {
      for (let i = 0; i < 40; i++) {
        await writeFile(join(dir, `f${String(i).padStart(2, '0')}`), JSON.stringify({ keyId: 'k', sealed: `s${i}` }));
      }
      await writeFile(join(dir, 'zz-corrupt'), '{bad json');
      const values = await new FsVaultKV(dir).values();
      expect(values).toHaveLength(40);
      expect(new Set(values.map((v) => v.sealed))).toEqual(new Set(Array.from({ length: 40 }, (_, i) => `s${i}`)));
      expect(values.every((v) => v.keyId === 'k')).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('returns an empty list for a missing directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ghostdrive-vault-'));
    await rm(dir, { recursive: true, force: true });
    await expect(new FsVaultKV(dir).values()).resolves.toEqual([]);
  });
});
