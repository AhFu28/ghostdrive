import { describe, expect, it } from 'vitest';
  import { GatewayBlockstore } from '../gateway.js';
  
  describe('GatewayBlockstore', () => {
    it('delete refuses instead of reporting a deletion that never happened', async () => {
      const store = new GatewayBlockstore({ gateways: ['https://gw.example'] });
      await expect(store.delete('bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).rejects.toThrow(/read-only/);
      await expect(store.put('bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', new Uint8Array([1]))).rejects.toThrow(/read-only/);
    });
  });
  