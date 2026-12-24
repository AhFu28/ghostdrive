import { describe, expect, it } from 'vitest';
import {
  RendezvousClient,
  collectRendezvous,
  publishRendezvous,
  type RendezvousAsker,
  type RendezvousEntry,
} from '../rendezvous.js';

const entry: RendezvousEntry = { id: 'peer-1', addrs: [], blob: 'aGVsbG8' }; // "hello"

function fake(answers: Record<string, RendezvousEntry[] | null>, asked: string[]): RendezvousAsker<string> {
  return {
    candidates: () => Object.keys(answers),
    ask: async (server) => {
      asked.push(server);
      return answers[server] ?? null;
    },
  };
}

describe('rendezvous publish/collect', () => {
  it('publish skips a dead known relay and counts only servers that answered', async () => {
    const asked: string[] = [];
    const filed = await publishRendezvous(fake({ dead: null, a: [], b: [], c: [] }, asked), 'key', new Uint8Array([1]));
    expect(filed).toBe(2);
    expect(asked).toEqual(['dead', 'a', 'b']);
  });

  it('publish reports zero when nobody answers, trying at most six candidates', async () => {
    const asked: string[] = [];
    const answers = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`s${i}`, null]));
    expect(await publishRendezvous(fake(answers, asked), 'key', new Uint8Array([1]))).toBe(0);
    expect(asked).toHaveLength(6);
  });

  it('collect falls through a dead first relay to a healthy one behind it', async () => {
    const asked: string[] = [];
    const blobs = await collectRendezvous(fake({ dead: null, healthy: [entry] }, asked), 'key');
    expect(blobs.map((b) => new TextDecoder().decode(b))).toEqual(['hello']);
    expect(asked).toEqual(['dead', 'healthy']);
  });

  it('collect stops at the first legitimately empty answer', async () => {
    const asked: string[] = [];
    expect(await collectRendezvous(fake({ empty: [], healthy: [entry] }, asked), 'key')).toEqual([]);
    expect(asked).toEqual(['empty']);
  });

  it('collect tries at most four candidates when nobody answers', async () => {
    const asked: string[] = [];
    const answers = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`s${i}`, null]));
    expect(await collectRendezvous(fake(answers, asked), 'key')).toEqual([]);
    expect(asked).toHaveLength(4);
  });

  it('ask answers null, not an empty list, when the dial throws', async () => {
    const node = {
      getConnections: () => [],
      dialProtocol: async () => {
        throw new Error('unreachable');
      },
    };
    const client = new RendezvousClient(node as never);
    await expect(client.ask({ toString: () => 'dead' } as never, 'key', null, 10)).resolves.toBeNull();
  });
});
