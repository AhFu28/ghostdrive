import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ErasureLayout } from '@ghostdrive/protocol';
import { withRepoFileLock } from './owner.js';

export type ConfigDeal =
  | { dealId: string; cap: string }
  | { dealId: string; shard: { layout: ErasureLayout; index: number } };

export interface ProviderConfig {
  rpcUrl: string;
  escrow: string;
  registry?: string;
  deals: ConfigDeal[];
  /** Accept deal offers from data owners automatically (see offers.ts). */
  offers?: { minPricePerGiBEpoch: string; maxStake: string; tokens?: string[] };
  /** Who runs this node, told to owners so they keep at most m shards of a file with one operator. */
  operator?: string;
}

const DECIMAL = /^\d+$/;

function damaged(repoPath: string, why: string): Error {
  return new Error(
    `provider.json in ${repoPath} is damaged (${why}); fix or remove it by hand — refusing to overwrite it, ` +
      'because the deals it records would be lost',
  );
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * provider.json, or null when there is none. A file that exists but does not parse, or whose shape
 * is not a provider config — a bare number where a deal id belongs, a non-decimal offer limit —
 * throws descriptively instead of reading as "no config": the old catch-all null let the next
 * writer (setup, offers, add, an accepted offer in the daemon) overwrite every recorded deal
 * with an empty list. Only ENOENT is absence.
 */
export async function readProviderConfig(repoPath: string): Promise<ProviderConfig | null> {
  let text: string;
  try {
    text = await readFile(join(repoPath, 'provider.json'), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch (err) {
    throw damaged(repoPath, `not JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!isRecord(raw)) throw damaged(repoPath, 'not an object');
  if (typeof raw.rpcUrl !== 'string' || !raw.rpcUrl) throw damaged(repoPath, 'rpcUrl is not a string');
  if (typeof raw.escrow !== 'string' || !raw.escrow) throw damaged(repoPath, 'escrow is not a string');
  if (raw.registry !== undefined && typeof raw.registry !== 'string') throw damaged(repoPath, 'registry is not a string');
  if (raw.operator !== undefined && typeof raw.operator !== 'string') throw damaged(repoPath, 'operator is not a string');
  if (!Array.isArray(raw.deals)) throw damaged(repoPath, 'deals is not a list');
  for (const [i, deal] of raw.deals.entries()) {
    if (!isRecord(deal)) throw damaged(repoPath, `deals[${i}] is not an object`);
    if (typeof deal.dealId !== 'string' || !DECIMAL.test(deal.dealId)) {
      throw damaged(repoPath, `deals[${i}].dealId is not a decimal string`);
    }
    const hasCap = typeof deal.cap === 'string' && deal.cap.length > 0;
    const hasShard = isRecord(deal.shard) && isRecord(deal.shard.layout) && Number.isInteger(deal.shard.index);
    if (!hasCap && !hasShard) throw damaged(repoPath, `deals[${i}] has neither a cap nor a shard`);
  }
  if (raw.offers !== undefined) {
    if (!isRecord(raw.offers)) throw damaged(repoPath, 'offers is not an object');
    for (const field of ['minPricePerGiBEpoch', 'maxStake'] as const) {
      const v = raw.offers[field];
      if (typeof v !== 'string' || !DECIMAL.test(v)) throw damaged(repoPath, `offers.${field} is not a decimal string`);
    }
    if (raw.offers.tokens !== undefined && (!Array.isArray(raw.offers.tokens) || raw.offers.tokens.some((t) => typeof t !== 'string'))) {
      throw damaged(repoPath, 'offers.tokens is not a list of strings');
    }
  }
  return raw as unknown as ProviderConfig;
}

/**
 * Change provider.json under its own lock (provider.lock, beside owner.lock): read after the lock
 * is held, let `fn` compute the next config from what is actually on disk, then write a temp file
 * and rename it over provider.json (mode 0600), so a CLI command and the daemon accepting an
 * offer cannot lose each other's deals and a torn write cannot empty the file. Returning null
 * from `fn` writes nothing. A damaged file throws from the read, byte-identical.
 */
export async function mutateProviderConfig<T>(
  repoPath: string,
  fn: (cfg: ProviderConfig | null) => { cfg: ProviderConfig; out: T } | null,
): Promise<T | null> {
  return withRepoFileLock(repoPath, 'provider.lock', 'provider.json', async () => {
    const current = await readProviderConfig(repoPath);
    const next = fn(current);
    if (!next) return null;
    const file = join(repoPath, 'provider.json');
    const tmp = `${file}.tmp`;
    await writeFile(tmp, `${JSON.stringify(next.cfg, null, 2)}\n`, { mode: 0o600 });
    await rename(tmp, file);
    return next.out;
  });
}
