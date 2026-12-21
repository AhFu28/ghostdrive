import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initRepo, loadConfig, setConfig, type NodeConfig } from '../repo.js';

describe('setConfig', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ghostdrive-repo-'));
    await initRepo(dir, { storageOnly: false });
  });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('32 concurrent updates to different keys all survive', async () => {
    await Promise.all(Array.from({ length: 32 }, (_, i) =>
      setConfig(dir, { ['key' + i]: i } as Partial<NodeConfig>)));
    const config = loadConfig(dir) as unknown as Record<string, unknown>;
    for (let i = 0; i < 32; i++) expect(config['key' + i]).toBe(i);
    expect(existsSync(join(dir, 'config.lock'))).toBe(false);
  });
});
