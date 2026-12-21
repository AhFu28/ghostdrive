// SPDX-License-Identifier: Apache-2.0
// The stdio bridge between an MCP client (local) and the daemon's HTTP MCP
// endpoint (remote). A request the bridge cannot deliver must still be
// answered: swallowing the failure leaves the agent waiting for a reply
// that will never come.

export interface McpBridgeTransport {
  onmessage?: (message: any) => void;
  onerror?: (error: Error) => void;
  onclose?: () => void;
  send(message: any): Promise<void>;
  close(): Promise<void>;
}

export function bridgeMcp(
  local: McpBridgeTransport,
  remote: McpBridgeTransport,
  log: (message: string) => void = console.error,
): void {
  local.onmessage = (message) => {
    void remote.send(message).catch((err: unknown) => {
      const detail = err instanceof Error ? err.message : String(err);
      log(`ghostdrive mcp: forward failed: ${detail}`);
      // Notifications carry no id and get no reply; a request must be
      // answered with an error for its id instead of hanging.
      if (message && typeof message === 'object' && typeof message.method === 'string' && message.id !== undefined && message.id !== null) {
        void local
          .send({
            jsonrpc: '2.0',
            id: message.id,
            error: { code: -32000, message: `ghostdrive mcp: request could not be delivered: ${detail}` },
          })
          .catch(() => undefined);
      }
    });
  };
  remote.onmessage = (message) => {
    void local.send(message);
  };
  remote.onerror = (err) => log(`ghostdrive mcp: ${err.message}`);
  local.onclose = () => {
    void remote.close();
  };
}
