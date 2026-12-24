/**
 * Add a mesh tunnel: listen, then persist the new list, rolling the listener back if persisting
 * fails.
 *
 * The old order was listen → assign the in-memory list → setConfig, with no rollback: a persist
 * failure returned an API error as if there were no tunnel, while the listener lived on forwarding
 * local traffic to the remote, the tunnel list showed it, the config did not, and a restart
 * silently removed it. Retrying the same name/port then passed the duplicate checks (the name was
 * excluded as a replacement) and died with EADDRINUSE on its own orphan listener, with no API
 * remove path to recover short of a restart; adding another port succeeded and left the first
 * tunnel listening unrecorded.
 *
 * Persisting first instead would leave a ghost config entry when listening fails, so the order is
 * listen → compute next list → persist → only then does the caller assign the list; on a persist
 * failure the just-opened server is closed and the error rethrown. A connection that completes in
 * the brief listen-to-rollback window is still forwarded once — that residual is inherent to
 * having to listen before recording, and the closed server stays in Mesh's server set until stop.
 * Same-name replacement and duplicate-port validation are unchanged.
 */
export async function addTunnelConfig<T extends { name: string }, S extends { close(): void }>(
  current: readonly T[],
  tunnel: T,
  listen: (tunnel: T) => Promise<S>,
  persist: (next: T[]) => Promise<void>,
): Promise<{ tunnels: T[]; server: S }> {
  const server = await listen(tunnel);
  const tunnels = [...current.filter((x) => x.name !== tunnel.name), tunnel];
  try {
    await persist(tunnels);
  } catch (err) {
    try {
      server.close();
    } catch {
      /* already closing: the persist error is the one to report */
    }
    throw err;
  }
  return { tunnels, server };
}
