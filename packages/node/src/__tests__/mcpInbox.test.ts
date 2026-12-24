import { describe, expect, it, vi } from 'vitest';
import { removeInboxMessages } from '../mcp.js';

describe('removeInboxMessages', () => {
  it('starts eight DELETEs at a time, never more, and attempts every id once', async () => {
    const ids = Array.from({ length: 32 }, (_, i) => `id-${i}`);
    const starts: string[] = [];
    const resolvers = new Map<string, () => void>();
    let active = 0;
    let peak = 0;
    const api = {
      call: (method: string, path: string): Promise<Response> => {
        expect(method).toBe('DELETE');
        const id = decodeURIComponent(path.replace('/v1/inbox/', ''));
        starts.push(id);
        active += 1;
        peak = Math.max(peak, active);
        return new Promise((resolve) => {
          resolvers.set(id, () => {
            active -= 1;
            resolve(undefined as unknown as Response);
          });
        });
      },
    };
    const pending = removeInboxMessages(api, ids);
    await vi.waitFor(() => expect(starts).toHaveLength(8));
    expect(peak).toBe(8);
    for (let done = 0; done < 32; done += 1) {
      resolvers.get(starts[done] as string)?.();
      if (done + 8 < 32) await vi.waitFor(() => expect(starts).toHaveLength(done + 9));
    }
    await pending;
    expect(peak).toBeLessThanOrEqual(8);
    expect([...starts].sort()).toEqual([...ids].sort());
  });

  it('swallows one failure per id and still attempts the rest', async () => {
    const attempted: string[] = [];
    const api = {
      call: async (_method: string, path: string): Promise<Response> => {
        attempted.push(path);
        if (path.endsWith('/id-3')) throw new Error('daemon refused');
        return undefined as unknown as Response;
      },
    };
    const ids = Array.from({ length: 16 }, (_, i) => `id-${i}`);
    await expect(removeInboxMessages(api, ids)).resolves.toBeUndefined();
    expect(attempted).toHaveLength(16);
  });

  it('makes no DELETE when there is nothing to remove, and duplicates per occurrence', async () => {
    const attempted: string[] = [];
    const api = {
      call: async (_method: string, path: string): Promise<Response> => {
        attempted.push(path);
        return undefined as unknown as Response;
      },
    };
    await removeInboxMessages(api, []);
    expect(attempted).toEqual([]);
    await removeInboxMessages(api, ['same', 'same']);
    expect(attempted).toEqual(['/v1/inbox/same', '/v1/inbox/same']);
  });
});
