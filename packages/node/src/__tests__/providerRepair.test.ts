import { describe, expect, it } from 'vitest';
import { ProviderService, type ProviderDeal, type ProviderOptions } from '../provider.js';

    describe('provider repair fetch concurrency', () => {
    it('starts the second block while the first fetch hangs, at most 8 in flight', async () => {
        const cids = Array.from({ length: 12 }, (_, i) => 'cid-' + i);
        const started: string[] = [];
        let active = 0;
        let peak = 0;
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const local = {
        get: async () => undefined,
        has: async () => true,
        put: async () => undefined,
        delete: async () => undefined,
        };
        const network = {
        get: async (cid: string) => {
            started.push(cid);
            active++;
            peak = Math.max(peak, active);
            if (cid === cids[0]) await gate;
            active--;
            return new Uint8Array([1]);
        },
        };
        const service = new ProviderService({ local, network, deals: [] } as unknown as ProviderOptions);
        const deal = {
        dealId: 1n,
        shard: {
            layout: {
            v: 1, k: 1, m: 1,
            stripes: cids.map((cid) => ({ data: [cid], sizes: [1], parity: ['parity-' + cid] })),
            },
            index: 0,
            replica: { v: 1, cids },
        },
        } as unknown as ProviderDeal;
        const preparing = service.prepare(deal);
        for (let i = 0; i < 100 && !started.includes(cids[1]!); i++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        }
        expect(started).toContain(cids[1]); // not held behind the hung first fetch
        expect(peak).toBeLessThanOrEqual(8);
        release();
        const prepared = await preparing;
        expect(prepared.bytes).toBe(12);
        expect(started).toHaveLength(12);
    });
    });
