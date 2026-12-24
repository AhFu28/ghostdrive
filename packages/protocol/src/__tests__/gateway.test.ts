import { describe, expect, it } from 'vitest';
import { cidOf } from '../cid.js';
import { GatewayBlockstore } from '../gateway.js';

const block = new TextEncoder().encode('gateway hedge block');
const GW1 = 'https://gw1.example';
const GW2 = 'https://gw2.example';
const GW3 = 'https://gw3.example';

function respond(ok: boolean, bytes: Uint8Array): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    arrayBuffer: async () => bytes.slice().buffer,
  } as Response;
}

describe('GatewayBlockstore hedging', () => {
  it('does not wait out a hanging gateway: the next starts after hedgeMs and the hanging attempt is aborted', async () => {
    const cid = await cidOf(block);
    const calls: string[] = [];
    let firstSignal: AbortSignal | undefined;
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url.startsWith(GW1)) {
        firstSignal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }
      return respond(true, block);
    }) as typeof fetch;
    const store = new GatewayBlockstore({ gateways: [GW1, GW2], hedgeMs: 20, timeoutMs: 60_000, fetchImpl });
    const started = Date.now();
    await expect(store.get(cid)).resolves.toEqual(block);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(calls).toHaveLength(2);
    expect(firstSignal?.aborted).toBe(true);
  });

  it('starts the next gateway immediately on a fast 404 or corrupt body, without waiting for the hedge', async () => {
    const cid = await cidOf(block);
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      if (url.startsWith(GW1)) return respond(false, new Uint8Array());
      if (url.startsWith(GW2)) return respond(true, new TextEncoder().encode('not the block'));
      return respond(true, block);
    }) as typeof fetch;
    const store = new GatewayBlockstore({ gateways: [GW1, GW2, GW3], hedgeMs: 60_000, fetchImpl });
    await expect(store.get(cid)).resolves.toEqual(block);
    expect(calls).toHaveLength(3);
  });

  it('resolves undefined when every gateway fails, and when there are no gateways', async () => {
    const cid = await cidOf(block);
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      if (url.startsWith(GW1)) return respond(false, new Uint8Array());
      if (url.startsWith(GW2)) throw new Error('connection refused');
      return respond(true, new TextEncoder().encode('not the block'));
    }) as typeof fetch;
    const store = new GatewayBlockstore({ gateways: [GW1, GW2, GW3], hedgeMs: 60_000, fetchImpl });
    await expect(store.get(cid)).resolves.toBeUndefined();
    expect(calls).toHaveLength(3);
    const empty = new GatewayBlockstore({ gateways: [], fetchImpl });
    await expect(empty.get(cid)).resolves.toBeUndefined();
    expect(calls).toHaveLength(3);
  });

  it('makes exactly one request when the first gateway answers fast', async () => {
    const cid = await cidOf(block);
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      return respond(true, block);
    }) as typeof fetch;
    const store = new GatewayBlockstore({ gateways: [GW1, GW2, GW3], hedgeMs: 1_000, fetchImpl });
    await expect(store.get(cid)).resolves.toEqual(block);
    expect(calls).toHaveLength(1);
  });
});
