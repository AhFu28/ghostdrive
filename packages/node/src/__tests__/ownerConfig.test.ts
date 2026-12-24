import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { OwnerConfigDamagedError, persistLiveSets, readOwnerConfig, writeOwnerConfig } from '../owner.js';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

async function repo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'owner-config-'));
  dirs.push(dir);
  return dir;
}

describe('readOwnerConfig', () => {
  it('a missing owner.json is still no config', async () => {
    const dir = await repo();
    expect(await readOwnerConfig(dir)).toBeNull();
  });

  it('damaged JSON is reported, not read as absent, and the file is untouched', async () => {
    const dir = await repo();
    const damaged = '{ "sets": [ { "id": "set-1", ';
    await writeFile(join(dir, 'owner.json'), damaged);
    await expect(readOwnerConfig(dir)).rejects.toBeInstanceOf(OwnerConfigDamagedError);
    await expect(readOwnerConfig(dir)).rejects.toThrow(/damaged or unreadable and was not overwritten/);
    expect(await readFile(join(dir, 'owner.json'), 'utf8')).toBe(damaged);
  });

  it('unparseable terms are reported, not read as absent', async () => {
    const dir = await repo();
    const damaged = JSON.stringify({
      sets: [{
        id: 'set-1', name: 'file', layout: { data: 1, parity: 0 }, deals: [],
        terms: { epochs: 'not-a-number', epochBlocks: '1', pricePerGiBEpoch: '1', token: '0x4444444444444444444444444444444444444444' },
      }],
    });
    await writeFile(join(dir, 'owner.json'), damaged);
    await expect(readOwnerConfig(dir)).rejects.toBeInstanceOf(OwnerConfigDamagedError);
    expect(await readFile(join(dir, 'owner.json'), 'utf8')).toBe(damaged);
  });

  it('persistLiveSets over a damaged file rejects without overwriting it', async () => {
    const dir = await repo();
    const damaged = '{ not json';
    await writeFile(join(dir, 'owner.json'), damaged);
    await expect(persistLiveSets(dir, { sets: [] } as never, [])).rejects.toBeInstanceOf(OwnerConfigDamagedError);
    expect(await readFile(join(dir, 'owner.json'), 'utf8')).toBe(damaged);
  });

  it('a valid config round-trips', async () => {
    const dir = await repo();
    await writeOwnerConfig(dir, { sets: [] } as never);
    const cfg = await readOwnerConfig(dir);
    expect(cfg).not.toBeNull();
    expect(cfg!.sets).toEqual([]);
  });
});
