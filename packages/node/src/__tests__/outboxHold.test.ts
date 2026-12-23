import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Envelope } from '@ghostdrive/protocol';
import { Outbox } from '../mailbox.js';

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }); });

// the outbox went on delivering what agents had queued after outgoing actions were paused
describe('the outbox while outgoing actions are paused', () => {
  it('holds what an agent queued until Resume, and still sends the person\'s own messages', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gd-outbox-'));
    dirs.push(dir);
    const sent: string[] = [];
    const outbox = new Outbox(dir, { deliver: async (e: Envelope) => { sent.push(e.id); return { ok: true }; } } as unknown as ConstructorParameters<typeof Outbox>[1]);
    let stopped = true;
    outbox.holdWhile(async () => stopped);
    const env = (id: string) => ({ id } as unknown as Envelope);
    await outbox.enqueue(env('a'.repeat(32)), Date.now(), { byAgent: true });
    await outbox.enqueue(env('b'.repeat(32)));
    await outbox.tick();
    await outbox.tick();
    expect(sent).toEqual(['b'.repeat(32)]);
    expect((await outbox.list()).map((i) => i.id)).toEqual(['a'.repeat(32)]);
    stopped = false;
    await outbox.tick();
    expect(sent).toEqual(['b'.repeat(32), 'a'.repeat(32)]);
    expect(await outbox.list()).toEqual([]);
    });
  });

  describe('the outbox pass with a hung recipient', () => {
    it('starts another recipient while one delivery hangs, without overtaking within a recipient', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'gd-outbox-'));
      dirs.push(dir);
      const started: string[] = [];
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const outbox = new Outbox(dir, { deliver: async (e: Envelope) => { started.push(e.id); if (e.id === 'a1'.repeat(32)) await gate; return { ok: true }; } } as unknown as ConstructorParameters<typeof Outbox>[1]);
      const env = (id: string, to: string) => ({ id: id.repeat(32), to } as unknown as Envelope);
      await outbox.enqueue(env('a1', 'alice'), Date.now() + 50);
      await outbox.enqueue(env('a2', 'alice'), Date.now() + 50);
      await outbox.enqueue(env('b1', 'bob'), Date.now() + 50);
      await new Promise((resolve) => setTimeout(resolve, 75)); // all three become due; enqueue alone must not start the pass
        const ticking = outbox.tick();
      for (let i = 0; i < 100 && !started.includes('b1'.repeat(32)); i++) await new Promise((resolve) => setTimeout(resolve, 5));
      expect(started).toContain('b1'.repeat(32)); // bob is not held behind alice's hung delivery
      expect(started).not.toContain('a2'.repeat(32)); // alice's second message does not overtake her first
      release();
      const results = await ticking;
      expect(results['a1'.repeat(32)]?.ok).toBe(true);
      expect(results['a2'.repeat(32)]?.ok).toBe(true);
      expect(results['b1'.repeat(32)]?.ok).toBe(true);
    });
  });
