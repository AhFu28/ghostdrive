// --exit-with-parent support (cli.ts daemon).
//
// The parent pid is read when this module is first imported. cli.ts imports
// it before anything else, so the value is the parent the daemon was spawned
// by -- not the init/launchd it was re-parented to if that parent died during
// the long startup before the watch is installed.
const initialParent = process.ppid;

/**
 * Call `onGone` once when the parent process changes (it died and this
 * process was re-parented). Checks immediately, so a parent that died during
 * startup is noticed at once, then polls. Returns a stop function.
 */
export function watchParentGone(onGone: () => void, intervalMs = 2000): () => void {
  let fired = false;
  const timer = setInterval(check, intervalMs);
  timer.unref();
  function check(): void {
    if (fired || process.ppid === initialParent) return;
    fired = true;
    clearInterval(timer);
    onGone();
  }
  check();
  return () => clearInterval(timer);
}
