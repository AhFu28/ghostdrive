import { lstat, writeFile } from 'node:fs/promises';

function existsError(out: string): Error {
  return new Error(`${out} already exists; pass --force to overwrite it`);
}

/** Refuse an existing output (including a symlink) before fetching, unless forced. */
export async function assertGetOutputAvailable(out: string, force?: boolean): Promise<void> {
  if (force) return;
  try {
    await lstat(out);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw err;
  }
  throw existsError(out);
}

/** Write fetched bytes without clobbering: 'wx' fails if the path appeared meanwhile. */
export async function writeGetOutput(out: string, bytes: Uint8Array, force?: boolean): Promise<void> {
  try {
    await writeFile(out, bytes, { flag: force ? 'w' : 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw existsError(out);
    throw err;
  }
}
