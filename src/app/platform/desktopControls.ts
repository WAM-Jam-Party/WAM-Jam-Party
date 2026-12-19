/**
 * Who holds the desktop controls away from the player.
 *
 * On a computer, the keyboard and the mouse walk the player and stand in for its hands (PCPlatform). Something that
 * takes the mouse and the keyboard for itself, such as the director's view of the stage, holds them here under a
 * name: while anyone holds them, the keys and buttons that drive the player and its hands are left alone. Releasing
 * them is still heard, so nothing stays pressed.
 */
const holders = new Set<string>()

export const desktopControls = {
    hold(name: string): void { holders.add(name) },
    release(name: string): void { holders.delete(name) },
    /** Whether the keyboard and the mouse drive the player and its hands. */
    isFree(): boolean { return holders.size === 0 },
}
