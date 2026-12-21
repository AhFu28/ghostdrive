import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryBlockstore, cidForBlock, chunkData } from '@ghostdrive/protocol';
import { adoptNewSets, readOwnerConfig, writeOwnerConfig } from '../owner.js';
import { createPin } from '../pins.js';
import { GhostNode } from '../node.js';
import { clearTokenMetaCache, type TokenReader } from '../tokenMeta.js';

const dirs: string[] = [];
afterEach(() => {
  clearTokenMetaCache();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setup() {
  clearTokenMetaCache();
  const dir = mkdtempSync(join(tmpdir(), 'ghostdrive-pin-term-'));
  dirs.push(dir);
  const store = new MemoryBlockstore();
  const node = new GhostNode(store);
  const data = new Uint8Array(10_000).fill(7);
  const blocks = chunkData(data);
  for (const b of blocks) await store.put(b.cid, b.data);
  const manifest = blocks.map((b) => b.cid).join(',');
  const cid = await cidForBlock(new TextEncoder().encode(manifest));
  const read: TokenReader = async () => ({ decimals: 6, symbol: 'USDC' });
  return { dir, node, cid, data, read };
}

describe('re-pinning for a longer term', () => {
  it('extends an unplaced pin from 1 to 3 months, adopts it live, and never extends an open deal', async () => {
    const { dir, node, cid, data, read } = await setup();
    const req = (months: number) => ({ cid, name: 'hot.bin', size: data.length, tier: 'hot' as const, months });
    const first = await createPin(node, dir, req(1), read);
    const live = readOwnerConfig(dir).sets;
    const epochs1 = live[0]!.terms.epochs;
    const second = await createPin(node, dir, req(3), read);
    expect(second.already).toBe(true);
    expect(second.repriced).toBe(true);
    const cfg = readOwnerConfig(dir);
    expect(cfg.sets[0]!.terms.epochs).toBeGreaterThan(epochs1);
    adoptNewSets(live, cfg.sets);
    expect(live[0]!.terms.epochs).toBe(cfg.sets[0]!.terms.epochs);
    const epochs3 = cfg.sets[0]!.terms.epochs;
    cfg.sets[0]!.deals[0]!.dealId = 7n;
    writeOwnerConfig(dir, cfg);
    const third = await createPin(node, dir, req(12), read);
    expect(third.repriced).toBeUndefined();
    expect(readOwnerConfig(dir).sets[0]!.terms.epochs).toBe(epochs3);
    expect(first.already).toBe(false);
  });
});
