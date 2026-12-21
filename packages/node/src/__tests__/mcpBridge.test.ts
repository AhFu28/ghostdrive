// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { bridgeMcp, type McpBridgeTransport } from '../mcpBridge.js';

function fakeTransport(failSend = false) {
  const sent: any[] = [];
  const transport: McpBridgeTransport = {
    send: async (message: any) => {
      if (failSend) throw new Error('daemon unreachable');
      sent.push(message);
    },
    close: async () => undefined,
  };
  return { transport, sent };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('bridgeMcp', () => {
  it('answers a request it cannot deliver with a -32000 error for its id', async () => {
    const local = fakeTransport();
    const remote = fakeTransport(true);
    bridgeMcp(local.transport, remote.transport, () => undefined);
    local.transport.onmessage?.({ jsonrpc: '2.0', id: 7, method: 'tools/list' });
    await tick();
    expect(local.sent).toHaveLength(1);
    expect(local.sent[0].id).toBe(7);
    expect(local.sent[0].error.code).toBe(-32000);
    expect(local.sent[0].error.message).toContain('daemon unreachable');
  });

  it('does not answer a notification it cannot deliver', async () => {
    const local = fakeTransport();
    const remote = fakeTransport(true);
    bridgeMcp(local.transport, remote.transport, () => undefined);
    local.transport.onmessage?.({ jsonrpc: '2.0', method: 'notifications/initialized' });
    await tick();
    expect(local.sent).toHaveLength(0);
  });

  it('forwards requests and replies when delivery works', async () => {
    const local = fakeTransport();
    const remote = fakeTransport();
    bridgeMcp(local.transport, remote.transport, () => undefined);
    const request = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    local.transport.onmessage?.(request);
    const reply = { jsonrpc: '2.0', id: 1, result: { tools: [] } };
    remote.transport.onmessage?.(reply);
    await tick();
    expect(remote.sent).toEqual([request]);
    expect(local.sent).toEqual([reply]);
  });
});
