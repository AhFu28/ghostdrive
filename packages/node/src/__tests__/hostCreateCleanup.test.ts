import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MemoryBlockstore } from '@ghostdrive/protocol';
import { registerHostStart } from '../extensions.js';
import { GhostNode, type GhostNodeOptions } from '../host.js';

// A host hook that fails only for the marker alias, so the first create below throws after
// libp2p is already listening, while the retry on the same port runs the hooks cleanly.
registerHostStart({
  name: 'create-cleanup-test',
  run: ({ options }) => {
    if (options.alias === 'create-cleanup-marker') throw new Error('marker hook failed');
  },
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe('GhostNode.create cleanup', () => {
  it('a create that fails part-way stops what it started, so the same port can be retried in-process', async () => {
    const port = await freePort();
    const mailDir = await mkdtemp(join(tmpdir(), 'ghostdrive-create-cleanup-'));
    const options = (alias: string): GhostNodeOptions => ({
      listen: [`/ip4/127.0.0.1/tcp/${port}`],
      identitySeed: new Uint8Array(32).fill(7),
      vaultRoot: new Uint8Array(32).fill(9),
      blocks: new MemoryBlockstore(),
      alias,
      bootstrap: [],
      mdns: false,
      mailDir,
    });
    await expect(GhostNode.create(options('create-cleanup-marker'))).rejects.toThrow('marker hook failed');
    // On main the failed create leaks its listening libp2p, so this retry dies with
    // EADDRINUSE and masks the hook error above.
    const node = await GhostNode.create(options('create-cleanup-retry'));
    await node.stop();
  }, 30_000);
});
