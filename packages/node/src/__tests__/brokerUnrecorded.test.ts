import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KeyRing, cidOf, SegmentBuilder, type ColdStore } from '@ghostdrive/protocol';
import { StorageBroker } from '../storageBroker.js';

let dir: string;
let broker: StorageBroker | undefined;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'gd-broker-unrecorded-')); });
afterEach(async () => { await broker?.stop(); broker = undefined; await rm(dir, { recursive: true, force: true }); });

describe('StorageBroker unrecorded segment', () => {
  it('retries only the record append on the next flush, without uploading again', async () => {
    const pieces = new Map<string, Uint8Array>();
    let puts = 0;
    const cold: ColdStore = {
      put: async (seg) => { puts++; const pieceCid = SegmentBuilder.rootOf(seg); pieces.set(pieceCid, seg); return { pieceCid, copies: 2 }; },
      read: async (pieceCid) => pieces.get(pieceCid),
    };
    await mkdir(join(dir, 'segments.jsonl'));
    broker = new StorageBroker({ dir, port: 0, cold, freeBytes: 1024 * 1024, segmentBytes: 4096, flushAfterMs: 0, legacyFreeUntil: Date.now() + 60_000 });
    await broker.start();
    const ring = await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about');
    const bytes = new TextEncoder().encode('placed-segment-block');
    const cid = await cidOf(bytes);
    const ts = Date.now();
    const sig = await ring.sign(new TextEncoder().encode(`ghostdrive-storage/v1\n${ring.did}\n${ts}\n${cid}`));
    const put = await fetch(`${broker.url}/v1/blocks/${cid}`, { method: 'PUT', body: bytes, headers: { 'x-ghost-did': ring.did, 'x-ghost-ts': String(ts), 'x-ghost-sig': sig } });
    expect(put.status).toBe(200);
    await expect(broker.flushCold(true)).rejects.toThrow();
    expect(puts).toBe(1);
    await rm(join(dir, 'segments.jsonl'), { recursive: true, force: true });
    await broker.flushCold(true);
    expect(puts).toBe(1);
    expect(await readFile(join(dir, 'segments.jsonl'), 'utf8')).toContain(cid);
    expect(await broker.block(cid)).toEqual(bytes);
  });
});
