/** Reference-counted pause: replacing one concert must not briefly restore the animated floor. */
export function createGroundPause(getRoot: () => { isEnabled(): boolean; setEnabled(value: boolean): void }) {
    let users = 0, wasEnabled = false;
    return {
        paused: () => users > 0,
        acquire() {
            if (users++ === 0) { const root = getRoot(); wasEnabled = root.isEnabled(); root.setEnabled(false); }
            let released = false;
            return () => { if (released) return; released = true;
                if (--users === 0) getRoot().setEnabled(wasEnabled);
            };
        },
    };
}
