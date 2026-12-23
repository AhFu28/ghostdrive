import { describe, expect, it } from 'vitest';
  import { hasSecureWebSocket } from '../probe.js';

  describe('hasSecureWebSocket', () => {
    it('dialing wss does not help when the node announces only tcp', () => {
      expect(hasSecureWebSocket(['/ip4/203.0.113.7/tcp/4001/p2p/peer'])).toBe(false);
    });

    it('dialing tcp is fine when the node announces wss', () => {
      expect(hasSecureWebSocket(['/ip4/203.0.113.7/tcp/4001/p2p/peer', '/dns4/node.example/tcp/443/wss/p2p/peer'])).toBe(true);
    });
  });
