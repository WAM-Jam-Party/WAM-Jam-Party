export interface PanelPosition { readonly left: number; readonly top: number }
interface Size { readonly width: number; readonly height: number }

export const panelMargin = 8;
/** Pixels before a press becomes a drag: a plain click still folds the panel or presses a button. */
export const dragThreshold = 5;

/** Keeps the whole panel on screen; a panel larger than the window stays aligned on its top left corner. */
export function clampPanel(position: PanelPosition, panel: Size, area: Size): PanelPosition {
  const bound = (value: number, size: number, available: number) => Math.max(panelMargin, Math.min(available - size - panelMargin, value));
  return { left: bound(position.left, panel.width, area.width), top: bound(position.top, panel.height, area.height) };
}

export function parsePanelPosition(text: string | null): PanelPosition | null {
  try {
    const value = JSON.parse(text ?? 'null') as PanelPosition | null;
    return value && Number.isFinite(value.left) && Number.isFinite(value.top) ? { left: value.left, top: value.top } : null;
  } catch { return null; }
}

/**
 * Drag anywhere on the panel except its controls (or only on `handle`, e.g. a title bar, when the panel scrolls);
 * double click on its background returns it to its place.
 */
export function attachDraggablePanel(panel: HTMLElement, storage: () => Storage, key = 'virtual-concert-state-panel', handle: HTMLElement = panel): () => void {
  const host = panel.ownerDocument.defaultView!;
  // Chosen place; what is shown is this place kept inside the window, whatever the current panel size.
  let position: PanelPosition | null = null, drag: { id: number; x: number; y: number; from: PanelPosition; moved: boolean } | null = null, suppressClick = false;
  const save = () => { try { if (position) storage().setItem(key, JSON.stringify(position)); else storage().removeItem(key); } catch { /* Private browsing: kept until reload. */ } };
  const place = (next: PanelPosition | null) => {
    position = next;
    panel.classList.toggle('is-placed', !!next);
    const shown = next && clampPanel(next, { width: panel.offsetWidth, height: panel.offsetHeight }, { width: host.innerWidth, height: host.innerHeight });
    panel.style.left = shown ? `${shown.left}px` : '';
    panel.style.top = shown ? `${shown.top}px` : '';
  };
  const control = (target: EventTarget | null) => target instanceof Element && !!target.closest('button, input, select, a, label');
  const down = (event: PointerEvent) => {
    suppressClick = false;
    if (event.button !== 0 || drag || control(event.target)) return;
    const { left, top } = panel.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, from: { left, top }, moved: false };
  };
  const move = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < dragThreshold) return;
      drag.moved = true; panel.classList.add('is-dragging');
      try { panel.setPointerCapture(event.pointerId); } catch { /* Pointer already released. */ }
    }
    place({ left: drag.from.left + dx, top: drag.from.top + dy });
  };
  const end = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    // The click following a drag must not fold the panel.
    suppressClick = drag.moved;
    if (drag.moved) { const { left, top } = panel.getBoundingClientRect(); position = { left, top }; save(); }
    drag = null; panel.classList.remove('is-dragging');
  };
  const click = (event: Event) => { if (suppressClick) { suppressClick = false; event.preventDefault(); event.stopPropagation(); } };
  const reset = (event: Event) => { if (control(event.target) || event.target instanceof Element && event.target.closest('summary')) return; place(null); save(); };
  // Keep the keyboard on the 3D view when the background is pressed.
  const mouse = (event: MouseEvent) => { if (!control(event.target) && !(event.target instanceof Element && event.target.closest('summary'))) event.preventDefault(); };
  let frame = 0;
  // Deferred: moving the panel inside its own size notification would loop.
  const fit = () => { host.cancelAnimationFrame(frame); frame = host.requestAnimationFrame(() => { if (position && !drag) place(position); }); };
  panel.classList.add('is-draggable');
  handle.addEventListener('pointerdown', down); handle.addEventListener('mousedown', mouse);
  host.addEventListener('pointermove', move); host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end);
  panel.addEventListener('click', click, true); handle.addEventListener('dblclick', reset);
  host.addEventListener('resize', fit);
  const observer = new ResizeObserver(fit);
  observer.observe(panel);
  let stored: string | null = null;
  try { stored = storage().getItem(key); } catch { /* Default place. */ }
  place(parsePanelPosition(stored));
  return () => {
    observer.disconnect(); host.cancelAnimationFrame(frame);
    handle.removeEventListener('pointerdown', down); handle.removeEventListener('mousedown', mouse);
    host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', end); host.removeEventListener('pointercancel', end);
    panel.removeEventListener('click', click, true); handle.removeEventListener('dblclick', reset);
    host.removeEventListener('resize', fit);
    drag = null; place(null); panel.classList.remove('is-draggable', 'is-dragging');
  };
}
