export interface ConnectorState {
  readonly on: boolean;
  readonly epoch: number;
}

export interface ConnectorPatch {
  readonly on?: boolean;
  readonly rotate?: boolean;
}

/**
 * The daemon's connector switch (on/off + link epoch), persisted before it takes effect.
 *
 * The old closure mutated `connectorOn`/`connectorEpoch` first and then awaited setConfig: a
 * persist failure returned an API error but the change had already taken effect in memory — a
 * rotate appeared to revoke the old link, yet a restart revived it at the old epoch; an off
 * appeared off until a restart turned it back on; and a retry after a failed rotate incremented
 * the epoch again, killing a link fetched after the failed attempt. Concurrent rotate/off could
 * also persist in the opposite order to the in-memory assignment.
 *
 * Here operations are serialized, the next state is computed, persisted, and only then assigned
 * (and logged): a failed persist changes nothing, a retry rotates exactly once, and the persisted
 * order is the order the operations were accepted. The secret format is unchanged. Serialization
 * is within this process; a CLI command writing the same config still applies on daemon restart.
 */
export function connectorControlFor(
  initial: ConnectorState,
  persist: (next: ConnectorState) => Promise<void>,
  log?: (next: ConnectorState, patch: ConnectorPatch) => void,
): { get(): ConnectorState; set(patch: ConnectorPatch): Promise<ConnectorState> } {
  let state: ConnectorState = { ...initial };
  let queue: Promise<void> = Promise.resolve();
  return {
    get: () => ({ ...state }),
    set: (patch) => {
      const run = queue.then(async () => {
        const next: ConnectorState = {
          on: patch.on !== undefined ? patch.on === true : state.on,
          epoch: state.epoch + (patch.rotate ? 1 : 0),
        };
        await persist(next);
        state = next;
        log?.(next, patch);
        return { ...state };
      });
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}
