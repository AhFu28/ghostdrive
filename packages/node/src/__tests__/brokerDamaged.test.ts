import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cidOf, SegmentBuilder, type ColdStore } from '@ghostdrive/protocol';
import { StorageBroker } from '../storageBroker.js';

const OWNER = 'did:key:zOwner';
let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'gd-broker-damaged-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function memoryCold() {
  const segments = new Map<string, Uint8Array>();
  const store: ColdStore = {
    kind: 'memory',
    putSegment: async (bytes) => { const id = SegmentBuilder.rootOf(bytes); segments.set(id, bytes); return { id, size: bytes.length }; },
    getSegment: async (id) => segments.get(id),
    hasSegment: async (id) => segments.has(id),
  };
  return { store, segments };
}

async function block(text: string) {
  const bytes = new TextEncoder().encode(text);
  return { cid: await cidOf(bytes), bytes };
}

describe('StorageBroker damaged pending blocks', () => {
  it('packs the healthy block, quarantines damaged ones, and a re-put packs again', async () => {
    const { store, segments } = memoryCold();
    const broker = await StorageBroker.open({ dir, cold: store, legacyFreeUntil: Date.now() + 60_000, flushAfterMs: 0, segmentBytes: 4096 });
    const bad1 = await block('damaged-one');
    const good = await block('healthy-block');
    const bad2 = await block('damaged-two');
    for (const b of [bad1, good, bad2]) await broker.put(b.cid, b.bytes, OWNER);
    const hot = (broker as unknown as { hot: { delete(cid: string): Promise<void>; put(cid: string, bytes: Uint8Array): Promise<void> } }).hot;
    for (const b of [bad1, bad2]) {
      await hot.delete(b.cid);
      await hot.put(b.cid, new TextEncoder().encode('corrupt-bytes'));
    }
    await broker.flushCold();
    expect(segments.size).toBe(1);
    expect(await broker.get(good.cid)).toEqual(good.bytes);
    expect(await broker.get(bad1.cid)).toBeUndefined();
    await broker.put(bad1.cid, bad1.bytes, OWNER);
    await broker.flushCold();
    expect(segments.size).toBe(2);
    expect(await broker.get(bad1.cid)).toEqual(bad1.bytes);
  });
});
