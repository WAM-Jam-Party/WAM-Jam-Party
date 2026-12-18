import type { ProjectionClock } from '../../../application/ports/projection';

/** Monotonic time and cancellable delays; every timer is cleared on abort. */
export function createProjectionClock(target: Pick<Window, 'setTimeout' | 'clearTimeout'> & { performance: Pick<Performance, 'now'> } = globalThis): ProjectionClock {
  return {
    now: () => target.performance.now(),
    delay(ms, signal) {
      return new Promise<void>((resolve, reject) => {
        if (signal.aborted) { reject(new Error('Délai annulé.')); return; }
        const abort = () => { target.clearTimeout(id); reject(new Error('Délai annulé.')); };
        const id = target.setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
        signal.addEventListener('abort', abort, { once: true });
      });
    },
  };
}
