import { draggedValue, framingSlidersModel, hubAxis, sameOrbit } from '../../../application/presentation/framingSlidersModel';
import type { FramingSliderId, FramingSlidersInput } from '../../../application/presentation/framingSlidersModel';
import { attachDraggablePanel } from '../attachDraggablePanel';

export interface FramingSliderActions {
  snapshot(): FramingSlidersInput;
  subscribe(listener: () => void): () => void;
  orbitTo(azimuthDegrees: number): void;
  elevateTo(elevationDegrees: number): void;
}

export const framingCircleStorageKey = 'virtual-concert-projection-framing';
const movedTitle = 'Glisser le cercle pour le déplacer · double-clic pour le remettre en place';
const sliderTitles: Readonly<Record<FramingSliderId, string>> = { orbit: 'Tourner autour de la scène', height: 'Monter ou descendre la caméra' };
/** Width of a native thumb: the part of the input its centre never reaches. */
const thumbPixels = 16;

/**
 * Movable projection circle: ORBITE and HAUTEUR native range inputs (keyboard accessible) crossing in a circle,
 * shown only while the projection is launched. Dragging a slider sets the goal of the general camera; dragging the
 * circle elsewhere moves it.
 */
export function attachFramingSliders(doc: Document, projection: FramingSliderActions, storage: () => Storage): () => void {
  const widget = doc.getElementById('projection-framing');
  const input = (id: FramingSliderId) => widget?.querySelector<HTMLInputElement>(`input[data-framing="${id}"]`) ?? null;
  const orbit = input('orbit'), height = input('height');
  if (!widget || !orbit || !height) return () => undefined;
  const value = (id: FramingSliderId) => widget.querySelector<HTMLElement>(`[data-framing="${id}-value"]`);
  const show = (id: FramingSliderId, slider: HTMLInputElement) => { const text = value(id); if (text) text.textContent = `${slider.value}°`; };
  const onOrbit = () => { projection.orbitTo(Number(orbit.value)); show('orbit', orbit); };
  const onHeight = () => { projection.elevateTo(Number(height.value)); show('height', height); };
  // Crossing: the hub above both inputs gives the drag to the slider of the first movement.
  const hub = widget.querySelector<HTMLElement>('[data-framing="hub"]');
  const sliderOf = (id: FramingSliderId) => id === 'orbit' ? orbit : height;
  let hubDrag: { id: number; x: number; y: number; axis: FramingSliderId | null; start: number } | null = null;
  const hubDown = (event: PointerEvent) => {
    event.stopPropagation();
    if (event.button !== 0 || orbit.disabled) return;
    event.preventDefault();
    hubDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, start: 0 };
    try { hub?.setPointerCapture(event.pointerId); } catch { /* Pointer already released. */ }
  };
  const hubMove = (event: PointerEvent) => {
    if (hubDrag?.id !== event.pointerId) return;
    const dx = event.clientX - hubDrag.x, dy = event.clientY - hubDrag.y;
    if (!hubDrag.axis) {
      hubDrag.axis = hubAxis(dx, dy);
      if (!hubDrag.axis) return;
      hubDrag.start = Number(sliderOf(hubDrag.axis).value);
      sliderOf(hubDrag.axis).focus();
    }
    const slider = sliderOf(hubDrag.axis), box = slider.getBoundingClientRect(), range = { min: Number(slider.min), max: Number(slider.max) };
    const next = hubDrag.axis === 'orbit' ? draggedValue(range, hubDrag.start, dx, box.width - thumbPixels) : draggedValue(range, hubDrag.start, -dy, box.height - thumbPixels);
    if (String(next) !== slider.value) { slider.value = String(next); slider.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  const hubEnd = (event: PointerEvent) => { if (hubDrag?.id === event.pointerId) hubDrag = null; };
  const keep = (event: Event) => { event.stopPropagation(); };
  const refresh = () => {
    const model = framingSlidersModel(projection.snapshot());
    widget.hidden = !model.visible;
    for (const [id, slider, state] of [['orbit', orbit, model.orbit], ['height', height, model.height]] as const) {
      slider.min = String(state.min); slider.max = String(state.max);
      slider.disabled = !model.enabled;
      slider.title = model.reason || sliderTitles[id];
      // −180° and 180° are the same place: the thumb stays where the user left it.
      const current = Number(slider.value);
      if (id === 'orbit' ? !sameOrbit(current, state.value) : current !== state.value) slider.value = String(state.value);
      show(id, slider);
      slider.setAttribute('aria-valuetext', `${slider.value}°`);
    }
    widget.dataset.state = model.enabled ? 'ready' : 'disabled';
    widget.title = model.reason || movedTitle;
  };
  orbit.addEventListener('input', onOrbit); height.addEventListener('input', onHeight);
  hub?.addEventListener('pointerdown', hubDown); hub?.addEventListener('pointermove', hubMove);
  hub?.addEventListener('pointerup', hubEnd); hub?.addEventListener('pointercancel', hubEnd); hub?.addEventListener('dblclick', keep);
  const detachDrag = attachDraggablePanel(widget, storage, framingCircleStorageKey);
  const unsubscribe = projection.subscribe(refresh);
  refresh();
  return () => {
    unsubscribe(); detachDrag();
    orbit.removeEventListener('input', onOrbit); height.removeEventListener('input', onHeight);
    hub?.removeEventListener('pointerdown', hubDown); hub?.removeEventListener('pointermove', hubMove);
    hub?.removeEventListener('pointerup', hubEnd); hub?.removeEventListener('pointercancel', hubEnd); hub?.removeEventListener('dblclick', keep);
    widget.hidden = true;
  };
}
