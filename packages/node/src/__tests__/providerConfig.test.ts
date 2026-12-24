import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mutateProviderConfig, readProviderConfig, type ProviderConfig } from '../providerConfig.js';

const base: ProviderConfig = { rpcUrl: 'http://rpc', escrow: '0xescrow', deals: [{ dealId: '1', cap: 'cap-1' }] };

async function tempRepo(contents?: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'provider-config-'));
  if (contents !== undefined) await writeFile(join(dir, 'provider.json'), contents);
  return dir;
}

describe('provider.json', () => {
  it('reads absent as null and a valid config back', async () => {
    const dir = await tempRepo();
    await expect(readProviderConfig(dir)).resolves.toBeNull();
    await mutateProviderConfig(dir, () => ({ cfg: base, out: undefined }));
    await expect(readProviderConfig(dir)).resolves.toEqual(base);
    expect(await readdir(dir)).not.toContain('provider.json.tmp');
  });

  it('concurrent mutations both survive: each reads after the lock', async () => {
    const dir = await tempRepo(JSON.stringify(base));
    const add = (dealId: string) =>
      mutateProviderConfig(dir, (cfg) => {
        if (!cfg) throw new Error('no config');
        return { cfg: { ...cfg, deals: [...cfg.deals, { dealId, cap: `cap-${dealId}` }] }, out: dealId };
      });
    await Promise.all([add('2'), add('3'), add('4')]);
    const cfg = await readProviderConfig(dir);
    expect(cfg?.deals.map((d) => d.dealId).sort()).toEqual(['1', '2', '3', '4']);
  });

  it('refuses a torn file descriptively and leaves it byte-identical', async () => {
    const torn = '{"rpcUrl":"http://rpc","escrow":"0x","deals":[{"dealId":"1","cap":"c"}';
    const dir = await tempRepo(torn);
    await expect(readProviderConfig(dir)).rejects.toThrow(/provider\.json .* is damaged/);
    await expect(mutateProviderConfig(dir, () => ({ cfg: base, out: undefined }))).rejects.toThrow(/damaged/);
    expect(await readFile(join(dir, 'provider.json'), 'utf8')).toBe(torn);
  });

  it('refuses a bare-number deal id and a non-decimal offer limit', async () => {
    const numeric = JSON.stringify({ ...base, deals: [{ dealId: 7, cap: 'cap-7' }] });
    const dirA = await tempRepo(numeric);
    await expect(readProviderConfig(dirA)).rejects.toThrow(/dealId is not a decimal string/);
    expect(await readFile(join(dirA, 'provider.json'), 'utf8')).toBe(numeric);
    const hexLimit = JSON.stringify({ ...base, offers: { minPricePerGiBEpoch: '0x10', maxStake: '5' } });
    const dirB = await tempRepo(hexLimit);
    await expect(readProviderConfig(dirB)).rejects.toThrow(/offers\.minPricePerGiBEpoch is not a decimal string/);
    expect(await readFile(join(dirB, 'provider.json'), 'utf8')).toBe(hexLimit);
  });

  it('a mutation returning null writes nothing and leaves no temp file', async () => {
    const contents = JSON.stringify(base);
    const dir = await tempRepo(contents);
    await expect(mutateProviderConfig(dir, () => null)).resolves.toBeNull();
    expect(await readFile(join(dir, 'provider.json'), 'utf8')).toBe(contents);
    expect((await readdir(dir)).filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });
});
