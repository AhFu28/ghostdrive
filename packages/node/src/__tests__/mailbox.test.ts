import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Inbox, readAll } from '../mailbox.js';

describe('mailbox directory reads', () => {
  it('readAll starts sixteen reads at a time and keeps readdir order', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mailbox-readall-'));
    const names = Array.from({ length: 32 }, (_, i) => `f${String(i).padStart(2, '0')}.json`);
    await Promise.all([...names, 'notes.txt'].map((n) => writeFile(join(dir, n), '{}')));
    const starts: string[] = [];
    const resolvers = new Map<string, () => void>();
    let active = 0;
    let peak = 0;
    const read = (path: string): Promise<string> => {
      const name = basename(path);
      starts.push(name);
      active += 1;
      peak = Math.max(peak, active);
      return new Promise((resolve) => {
        resolvers.set(name, () => {
          active -= 1;
          resolve(name === 'f07.json' ? 'not json' : JSON.stringify({ name }));
        });
      });
    };
    const pending = readAll<{ name: string }>(dir, read);
    await vi.waitFor(() => expect(starts).toHaveLength(16));
    expect(peak).toBe(16);
    // Complete the first batch in reverse order; the Map must not follow completion order.
    for (const name of [...starts].reverse()) resolvers.get(name)?.();
    await vi.waitFor(() => expect(starts).toHaveLength(32));
    for (const name of [...starts.slice(16)].reverse()) resolvers.get(name)?.();
    const out = await pending;
    expect(peak).toBeLessThanOrEqual(16);
    expect(starts).not.toContain('notes.txt');
    const expected = (await readdir(dir))
      .filter((n) => n.endsWith('.json') && n !== 'f07.json')
      .map((n) => n.slice(0, -5));
    expect([...out.keys()]).toEqual(expected);
    for (const [id, value] of out) expect(value.name).toBe(`${id}.json`);
  });

  it('Inbox load accounting is unchanged: sender, bytes and corrupt placeholder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mailbox-inbox-'));
    const seeded = JSON.stringify({
      envelope: { id: 'aaaaaaaaaaaaaaaaaaaa', from: 'Sender@Example' },
      receivedAt: 1,
    });
    await writeFile(join(dir, 'aaaaaaaaaaaaaaaaaaaa.json'), seeded);
    await writeFile(join(dir, 'bbbbbbbbbbbbbbbbbbbb.json'), 'not json');
    await writeFile(join(dir, 'notes.txt'), 'ignored');
    const env = { id: 'cccccccccccccccccccc', from: 'sender@example' } as never;
    // The seeded sender already holds its one allowed envelope.
    await expect(new Inbox(dir, { maxPerSender: 1 }).put(env)).resolves.toBe('full');
    // Valid item + corrupt placeholder fill a two-item inbox; the .txt file does not count.
    await expect(new Inbox(dir, { maxItems: 2 }).put(env)).resolves.toBe('full');
    // The seeded bytes alone exhaust a byte budget of exactly their size.
    await expect(new Inbox(dir, { maxBytes: Buffer.byteLength(seeded) }).put(env)).resolves.toBe('full');
  });
});
