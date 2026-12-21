import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertGetOutputAvailable, writeGetOutput } from '../getOut.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghostdrive-get-out-'));
  dirs.push(dir);
  return dir;
}
const bytes = (s: string) => new TextEncoder().encode(s);

describe('get output', () => {
  it('refuses an existing file and leaves it intact, force overwrites', async () => {
    const out = join(tmp(), 'file.txt');
    writeFileSync(out, 'original');
    await expect(assertGetOutputAvailable(out)).rejects.toThrow(/already exists; pass --force/);
    await expect(writeGetOutput(out, bytes('fetched'))).rejects.toThrow(/already exists; pass --force/);
    expect(readFileSync(out, 'utf8')).toBe('original');
    await assertGetOutputAvailable(out, true);
    await writeGetOutput(out, bytes('fetched'), true);
    expect(readFileSync(out, 'utf8')).toBe('fetched');
  });

  it('writes a new file and refuses a symlink without touching its target', async () => {
    const dir = tmp();
    const fresh = join(dir, 'fresh.txt');
    await assertGetOutputAvailable(fresh);
    await writeGetOutput(fresh, bytes('new'));
    expect(readFileSync(fresh, 'utf8')).toBe('new');
    const target = join(dir, 'target.txt');
    writeFileSync(target, 'target');
    const link = join(dir, 'link.txt');
    symlinkSync(target, link);
    await expect(assertGetOutputAvailable(link)).rejects.toThrow(/already exists; pass --force/);
    await expect(writeGetOutput(link, bytes('fetched'))).rejects.toThrow(/already exists; pass --force/);
    expect(readFileSync(target, 'utf8')).toBe('target');
  });
});
