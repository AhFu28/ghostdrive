import { afterEach, describe, expect, it, vi } from 'vitest';

const realPpid = process.ppid;
let ppid = realPpid;

function stubPpid(value: number): void {
  ppid = value;
  Object.defineProperty(process, 'ppid', { configurable: true, get: () => ppid });
}

async function loadWatch(): Promise<typeof import('../parentWatch.js')> {
  vi.resetModules();
  return import('../parentWatch.js');
}

afterEach(() => {
  Object.defineProperty(process, 'ppid', { configurable: true, value: realPpid });
  vi.useRealTimers();
  vi.resetModules();
});

describe('watchParentGone', () => {
  it('fires at once when the parent died during startup, and only once', async () => {
    vi.useFakeTimers();
    stubPpid(4242);
    const { watchParentGone } = await loadWatch();
    ppid = 1; // re-parented to init before the watch was installed
    const onGone = vi.fn();
    watchParentGone(onGone);
    expect(onGone).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('polls while the parent lives and fires once when it goes', async () => {
    vi.useFakeTimers();
    stubPpid(4242);
    const { watchParentGone } = await loadWatch();
    const onGone = vi.fn();
    const stop = watchParentGone(onGone);
    vi.advanceTimersByTime(10_000);
    expect(onGone).not.toHaveBeenCalled();
    ppid = 1;
    vi.advanceTimersByTime(2000);
    expect(onGone).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(onGone).toHaveBeenCalledTimes(1);
    stop();
  });
});
