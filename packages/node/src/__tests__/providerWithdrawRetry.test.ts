import { describe, expect, it, vi } from 'vitest';
import { ProviderService, type ProviderEvent } from '../provider.js';

const TOKEN = '0x1111111111111111111111111111111111111111' as const;
const PROVIDER = '0x2222222222222222222222222222222222222222' as const;
const ESCROW = '0x3333333333333333333333333333333333333333' as const;
const HASH = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;

// Exercises only the public surface: a failed withdraw() is seeded through
// withdraw() itself, and retries are observed through tick() and the mocked
// chain clients. No private fields are read or written.
function makeService(writeContract: () => Promise<unknown>, owed = { value: 5n }) {
  const events: ProviderEvent[] = [];
  const service = new ProviderService({
    publicClient: {
      readContract: vi.fn(async () => owed.value),
      waitForTransactionReceipt: vi.fn(async () => ({ status: 'success' })),
    } as never,
    walletClient: {
      account: { address: PROVIDER },
      chain: undefined,
      writeContract,
    } as never,
    escrow: ESCROW,
    local: {} as never,
    network: {} as never,
    deals: [],
    onEvent: (event) => events.push(event),
  });
  return { service, events, owed };
}

describe('provider withdraw retry', () => {
  it('retries a failed withdraw on the next tick and then stops', async () => {
    const writeContract = vi
      .fn()
      .mockRejectedValueOnce(new Error('rpc down'))
      .mockResolvedValue(HASH);
    const { service } = makeService(writeContract);

    await expect(service.withdraw(TOKEN)).rejects.toThrow('rpc down');
    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(2);

    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(2);
  });

  it('keeps retrying while the withdraw keeps failing, reporting each retry', async () => {
    const writeContract = vi
      .fn()
      .mockRejectedValueOnce(new Error('rpc down'))
      .mockRejectedValueOnce(new Error('still down'))
      .mockResolvedValue(HASH);
    const { service, events } = makeService(writeContract);

    await expect(service.withdraw(TOKEN)).rejects.toThrow('rpc down');
    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        kind: 'error',
        detail: expect.stringContaining('withdraw retry'),
      }),
    );

    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(3);
    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(3);
  });

  it('stops retrying once the escrow owes nothing', async () => {
    const writeContract = vi.fn().mockRejectedValue(new Error('rpc down'));
    const { service, owed } = makeService(writeContract);

    await expect(service.withdraw(TOKEN)).rejects.toThrow('rpc down');
    owed.value = 0n;
    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(1);

    owed.value = 5n;
    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(1);
  });

  it('does not interleave a second tick with an in-flight retry', async () => {
    let release!: () => void;
    const writeContract = vi
      .fn()
      .mockRejectedValueOnce(new Error('rpc down'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(HASH);
          }),
      );
    const { service } = makeService(writeContract);

    await expect(service.withdraw(TOKEN)).rejects.toThrow('rpc down');
    const ticking = service.tick();
    await vi.waitFor(() => expect(writeContract).toHaveBeenCalledTimes(2));

    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(2);

    release();
    await ticking;
    await service.tick();
    expect(writeContract).toHaveBeenCalledTimes(2);
  });
});
