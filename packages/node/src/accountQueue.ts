import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * One transaction at a time per sending account: the keeper (main-wallet refunds, deals the main wallet pays) and the
 * deal-wallet pool (top-ups from the main wallet) send from the same account, and two sends racing for one nonce make
 * one of them fail or replace the other.
 */
const queues = new Map<string, Promise<unknown>>();
// Accounts whose queue slot the current async context already holds. A nested
// serialized() for one of them must run inside that slot: queueing it behind
// the outer send waits for itself and poisons the account's queue for ever.
const held = new AsyncLocalStorage<ReadonlySet<string>>();

export function serialized<T>(account: string, fn: () => Promise<T>): Promise<T> {
  const key = account.toLowerCase();
  const inside = held.getStore();
  if (inside?.has(key)) return fn();
  const go = () => held.run(new Set([...(inside ?? []), key]), fn);
  const run = (queues.get(key) ?? Promise.resolve()).then(go, go);
  const settled = run.catch(() => undefined);
  queues.set(key, settled);
  void settled.then(() => { if (queues.get(key) === settled) queues.delete(key); });
  return run;
}
