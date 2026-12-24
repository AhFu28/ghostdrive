import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { makeFaucetKey } from '../faucet.js';

const KEY = `0x${'11'.repeat(32)}` as const;
const ADDRESS = privateKeyToAccount(KEY).address;

async function tempFile(contents?: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'faucet-key-'));
  const file = join(dir, 'relayer.env');
  if (contents !== undefined) await writeFile(file, contents);
  return file;
}

describe('makeFaucetKey', () => {
  it('keeps an existing key written with spaces, quotes and CRLF, byte-identical', async () => {
    const contents = `OTHER=1\r\n GHOSTDRIVE_FAUCET_KEY = "${KEY}" \r\n`;
    const file = await tempFile(contents);
    await expect(makeFaucetKey(file)).resolves.toEqual({ address: ADDRESS, created: false });
    expect(await readFile(file, 'utf8')).toBe(contents);
  });

  it('keeps an existing single-quoted key with no trailing newline', async () => {
    const contents = `GHOSTDRIVE_FAUCET_KEY='${KEY}'`;
    const file = await tempFile(contents);
    await expect(makeFaucetKey(file)).resolves.toEqual({ address: ADDRESS, created: false });
    expect(await readFile(file, 'utf8')).toBe(contents);
  });

  it('refuses a broken assignment and leaves the file intact', async () => {
    const contents = 'OTHER=1\nGHOSTDRIVE_FAUCET_KEY=not-a-key\n';
    const file = await tempFile(contents);
    await expect(makeFaucetKey(file)).rejects.toThrow(/GHOSTDRIVE_FAUCET_KEY/);
    expect(await readFile(file, 'utf8')).toBe(contents);
  });

  it('refuses duplicate assignments instead of picking one silently', async () => {
    const contents = `GHOSTDRIVE_FAUCET_KEY=${KEY}\nGHOSTDRIVE_FAUCET_KEY=${KEY}\n`;
    const file = await tempFile(contents);
    await expect(makeFaucetKey(file)).rejects.toThrow(/more than once/);
    expect(await readFile(file, 'utf8')).toBe(contents);
  });

  it('appends a new key only when no assignment exists, preserving other variables', async () => {
    const file = await tempFile('OTHER=1');
    const first = await makeFaucetKey(file);
    expect(first.created).toBe(true);
    const text = await readFile(file, 'utf8');
    expect(text.startsWith('OTHER=1\nGHOSTDRIVE_FAUCET_KEY=0x')).toBe(true);
    expect(text.match(/GHOSTDRIVE_FAUCET_KEY=/g)).toHaveLength(1);
    await expect(makeFaucetKey(file)).resolves.toEqual({ address: first.address, created: false });
    expect(await readFile(file, 'utf8')).toBe(text);
  });

  it('creates the file when absent and refuses a directory path', async () => {
    const file = await tempFile();
    const made = await makeFaucetKey(file);
    expect(made.created).toBe(true);
    expect(await readFile(file, 'utf8')).toMatch(/^GHOSTDRIVE_FAUCET_KEY=0x[0-9a-f]{64}\n$/);
    const dir = await mkdtemp(join(tmpdir(), 'faucet-key-dir-'));
    await expect(makeFaucetKey(dir)).rejects.toThrow();
  });
});
