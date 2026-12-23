import { describe, expect, it } from 'vitest';
import { IDBTable } from '../blockstore.js';

// Minimal fake IndexedDB surface for IDBTable: the test fires request and
// transaction events by hand, in the order a real database could.
function fakeTable() {
  const request = {
    onsuccess: null as null | (() => void),
    onerror: null as null | (() => void),
    error: null as Error | null,
    result: 'k' as unknown,
  };
  const store = { put: () => request, delete: () => request };
  const transaction = {
    oncomplete: null as null | (() => void),
    onerror: null as null | (() => void),
    onabort: null as null | (() => void),
    error: null as Error | null,
    objectStore: () => store,
  };
  const db = { transaction: () => transaction };
  const table = new IDBTable<string>(Promise.resolve(db as unknown as IDBDatabase), 'blocks');
  return { table, request, transaction };
}

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('IDBTable writes', () => {
  it('does not settle on request success; resolves when the transaction commits', async () => {
    const { table, request, transaction } = fakeTable();
    let settled = false;
    const pending = table.put('k', 'v').then(() => {
      settled = true;
    });
    await tick();
    request.onsuccess?.();
    await tick();
    expect(settled).toBe(false);
    transaction.oncomplete?.();
    await pending;
    expect(settled).toBe(true);
  });

  it('rejects when the transaction aborts after the request succeeded', async () => {
    const { table, request, transaction } = fakeTable();
    const pending = table.delete('k');
    const assertion = expect(pending).rejects.toThrow('boom');
    await tick();
    request.onsuccess?.();
    transaction.error = new Error('boom');
    transaction.onabort?.();
    await assertion;
  });

  it('falls back to the request error when the transaction has none', async () => {
    const { table, request, transaction } = fakeTable();
    const pending = table.put('k', 'v');
    const assertion = expect(pending).rejects.toThrow('request failed');
    await tick();
    request.error = new Error('request failed');
    request.onerror?.();
    transaction.onabort?.();
    await assertion;
  });
});
