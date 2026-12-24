/**
 * Read-only block store backed by public IPFS gateways (trustless: every block is verified).
 * Because v3 blocks are plain raw IPFS blocks, a block pinned anywhere in the IPFS network can be fetched
 * here with `?format=raw` and checked against its CID before anything else happens.
 */

import { verifyBlock, parseCID } from './cid.js';
import type { Blockstore } from './blockstore.js';

export const DEFAULT_GATEWAYS: readonly string[] = Object.freeze([
  'https://w3s.link',
  'https://ipfs.io',
  'https://dweb.link',
  'https://cloudflare-ipfs.com',
]);

export interface GatewayOptions {
  readonly gateways?: readonly string[];
  readonly timeoutMs?: number;
  /** Start the next gateway if no verified block arrived within this long (default 2000). */
  readonly hedgeMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export class GatewayBlockstore implements Blockstore {
  private readonly gateways: readonly string[];
  private readonly timeoutMs: number;
  private readonly hedgeMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GatewayOptions = {}) {
    this.gateways = options.gateways ?? DEFAULT_GATEWAYS;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.hedgeMs = options.hedgeMs ?? 2_000;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async get(cid: string): Promise<Uint8Array | undefined> {
    parseCID(cid);
    // Hedge, don't race: the first gateway starts at once and the next only if no verified block
    // arrived within hedgeMs (or the latest attempt failed fast), so a hanging gateway costs the
    // hedge window instead of its whole timeout, while the normal case stays a single request to
    // a single public operator. The first verified block aborts the attempts still in flight.
    const controllers: AbortController[] = [];
    return new Promise<Uint8Array | undefined>((resolve) => {
      let next = 0;
      let pending = 0;
      let settled = false;
      const finish = (value: Uint8Array | undefined): void => {
        if (settled) return;
        settled = true;
        for (const controller of controllers) controller.abort();
        resolve(value);
      };
      const launch = (): void => {
        if (settled || next >= this.gateways.length) return;
        const index = next;
        next += 1;
        const gw = this.gateways[index]!;
        pending += 1;
        const controller = new AbortController();
        controllers.push(controller);
        const deadline = setTimeout(() => controller.abort(), this.timeoutMs);
        const hedge = setTimeout(launch, this.hedgeMs);
        void (async () => {
          try {
            const base = gw.endsWith('/') ? gw.slice(0, -1) : gw;
            const res = await this.fetchImpl(`${base}/ipfs/${cid}?format=raw`, {
              headers: { Accept: 'application/vnd.ipld.raw' },
              signal: controller.signal,
            });
            if (res.ok) {
              const bytes = new Uint8Array(await res.arrayBuffer());
              if (await verifyBlock(bytes, cid)) {
                finish(bytes);
                return;
              }
            }
          } catch {
            // A failed or aborted attempt just lets the next gateway start.
          } finally {
            clearTimeout(deadline);
            clearTimeout(hedge);
          }
          pending -= 1;
          if (settled) return;
          if (index === next - 1 && next < this.gateways.length) launch();
          else if (pending === 0) {
            if (next < this.gateways.length) launch();
            else finish(undefined);
          }
        })();
      };
      if (this.gateways.length === 0) finish(undefined);
      else launch();
    });
  }

  async has(cid: string): Promise<boolean> {
    return (await this.get(cid)) !== undefined;
  }

  put(): Promise<void> { return Promise.reject(new Error('GatewayBlockstore is read-only; use a pinner to publish')); }
  delete(): Promise<void> { return Promise.resolve(); }
  async *keys(): AsyncIterable<string> { /* a gateway cannot enumerate */ }
}

/** Something that can make a block durable on IPFS (Pinata, web3.storage, a kubo node, …). */
export interface Pinner {
  /** Pins `bytes` and resolves with the CID the service reports; implementations must reject on mismatch. */
  pinBlock(cid: string, bytes: Uint8Array): Promise<{ cid: string; provider: string }>;
}
