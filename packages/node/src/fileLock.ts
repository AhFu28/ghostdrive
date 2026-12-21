import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomBytes } from '@ghostdrive/protocol';

// One process-wide queue per lock path: callers in this process never race
// each other for the file lock below, they simply take turns.
const queues = new Map<string, Promise<unknown>>();

async function delay(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

/**
 * Cross-process file lock, the class of the owner lock: an exclusive-create
 * file holding a random token, renewed while held so a live holder never
 * looks stale, taken over only once it is stale, and released only by the
 * token that holds it. Serialized in-process first.
 */
export async function withFileLock<T>(
  lockPath: string,
  fn: () => Promise<T>,
  opts: { staleMs?: number; renewMs?: number; waitMs?: number; label?: string } = {},
): Promise<T> {
  const staleMs = opts.staleMs ?? 30_000;
  const renewMs = opts.renewMs ?? 10_000;
  const waitMs = opts.waitMs ?? 120_000;
  const previous = queues.get(lockPath) ?? Promise.resolve();
  let releaseQueue!: () => void;
  const mine = new Promise<void>((resolve) => { releaseQueue = resolve; });
  queues.set(lockPath, previous.then(() => mine));
  await previous.catch(() => undefined);
  try {
    await mkdir(dirname(lockPath), { recursive: true });
    const token = Buffer.from(randomBytes(16)).toString('hex');
    const deadline = Date.now() + waitMs;
    for (;;) {
      try {
        const handle = await open(lockPath, 'wx', 0o600);
        try { await handle.writeFile(token); } finally { await handle.close(); }
        break;
      } catch (e) {
        if ((e as { code?: string }).code !== 'EEXIST') throw e;
        const info = await stat(lockPath).catch(() => undefined);
        if (info && Date.now() - info.mtimeMs > staleMs) {
          // Take over a stale lock by renaming it aside: only one contender
          // wins the rename, the rest see ENOENT and retry the create.
          const aside = lockPath + '.stale.' + token;
          try {
            await rename(lockPath, aside);
            await rm(aside, { force: true });
          } catch { /* another contender took it */ }
          continue;
        }
        if (Date.now() > deadline) throw new Error((opts.label ?? 'file') + ' lock is held by another process');
        await delay(25 + Math.random() * 50);
      }
    }
    const renew = setInterval(() => {
      void (async () => {
        const held = await readFile(lockPath, 'utf8').catch(() => '');
        if (held === token) await writeFile(lockPath, token).catch(() => undefined);
      })();
    }, renewMs);
    renew.unref?.();
    try {
      return await fn();
    } finally {
      clearInterval(renew);
      const held = await readFile(lockPath, 'utf8').catch(() => '');
      if (held === token) await rm(lockPath, { force: true });
    }
  } finally {
    releaseQueue();
  }
}
