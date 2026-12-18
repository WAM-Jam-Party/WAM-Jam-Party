/**
 * Closes the open help with one click anywhere outside its text (addition of 14 December 2026). That click only
 * closes the help: it is consumed, so it neither moves the view, nor selects a camera, nor presses a key (pressing
 * AIDE again would otherwise reopen it). A click inside the help keeps it open, to read and scroll.
 */
export function attachHelpDismiss(document: Document, isOpen: () => boolean, close: () => void): () => void {
  const host = document.defaultView!;
  const help = () => document.getElementById('help-text');
  let swallow: number | null = null;
  const consume = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const down = (event: PointerEvent) => {
    if (!isOpen()) return;
    if (event.target && help()?.contains(event.target as Node)) return;
    consume(event); swallow = event.pointerId; close();
  };
  // The rest of the closing click (release, click, mouse events) is consumed too.
  const rest = (event: Event) => {
    if (swallow === null) return;
    consume(event);
    if (event.type === 'click' || event.type === 'pointercancel') swallow = null;
  };
  const up = (event: PointerEvent) => {
    if (swallow !== event.pointerId) return;
    consume(event);
    // A release outside any element sends no click: stop waiting for it.
    host.setTimeout(() => { swallow = null; }, 0);
  };
  host.addEventListener('pointerdown', down, true);
  host.addEventListener('pointerup', up, true);
  for (const type of ['mousedown', 'mouseup', 'click', 'pointercancel'] as const) host.addEventListener(type, rest, true);
  return () => {
    host.removeEventListener('pointerdown', down, true);
    host.removeEventListener('pointerup', up, true);
    for (const type of ['mousedown', 'mouseup', 'click', 'pointercancel'] as const) host.removeEventListener(type, rest, true);
  };
}
