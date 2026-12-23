import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeTickets, type HeldTicket } from '../repair.js';

describe('writeTickets temp file', () => {
  it('two concurrent writes do not share one temp file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gd-tickets-'));
    try {
      const list = (mark: string): HeldTicket[] =>
        Array.from({ length: 200 }, (_, i) => ({ mark, i, blob: mark.repeat(4000) })) as unknown as HeldTicket[];
      const a = list('a');
      const b = list('b');
      await Promise.all([writeTickets(dir, a), writeTickets(dir, b)]);
      const written = JSON.parse(await readFile(join(dir, 'repair-tickets.json'), 'utf8')) as unknown;
      expect([JSON.stringify(a), JSON.stringify(b)]).toContain(JSON.stringify(written));
      expect((await readdir(dir)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
