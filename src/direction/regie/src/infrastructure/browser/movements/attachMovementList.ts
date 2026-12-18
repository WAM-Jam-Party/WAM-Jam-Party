import type { MovementStorage, RecorderSnapshot } from '../../../application/commands/cameraRecorder';
import type { CameraMovement } from '../../../domain/cameras/cameraMovement';
import { movementPreviewCycle, movementPreviewFrame } from '../../../domain/cameras/cameraMovement';
import { attachDraggablePanel } from '../attachDraggablePanel';

export interface MovementListActions {
  snapshot(): RecorderSnapshot;
  subscribe(listener: () => void): () => void;
  accept(): void;
  refuse(): void;
  stopRecording(): void;
  apply(name: string): void;
  broadcast(name: string): Promise<void>;
  stopPlayback(): void;
  remove(name: string): void;
  report(error: unknown): void;
}
/** Flip-book stills of a recorded movement, as image URLs (first to last view). */
export type MovementPreviews = (movement: CameraMovement) => Promise<readonly string[]>;

/** Versioned, local to this browser; nothing is sent anywhere. */
export function createMovementStorage(host: Pick<Window, 'localStorage'>, key = 'virtual-concert-movements'): MovementStorage {
  return { load: () => host.localStorage.getItem(key), save: (text) => host.localStorage.setItem(key, text) };
}

/** Same movement, same stills: a new recording under a reused name is captured again. */
export const previewKey = (movement: CameraMovement) => `${movement.name}:${movement.camera}:${movement.durationMs}:${movement.samples.length}`;
/** Refresh of the flip-books while the gallery is open. */
export const previewTickMs = 100;
export const movementGalleryStorageKey = 'virtual-concert-movement-gallery';
/**
 * Card size from the number of movements: two large cards per row, then three, then four per row like the effect
 * gallery (its card size is the smallest); more movements make a scrolling list, as there.
 */
export function movementCardSize(count: number): 'large' | 'medium' | 'small' {
  return count <= 2 ? 'large' : count === 3 ? 'medium' : 'small';
}

/**
 * Recording question, and the gallery of recorded movements (revision of 16 December 2026): the header button opens
 * a window like the effect gallery, with one card per movement and a looping preview of what the camera filmed.
 * Stills are captured only while the gallery is open, one movement at a time, and kept until the movement changes.
 */
export function attachMovementList(doc: Document, actions: MovementListActions, previews?: MovementPreviews, storage: () => Storage = () => doc.defaultView!.localStorage): () => void {
  const prompt = doc.getElementById('movement-prompt'), question = doc.getElementById('movement-question');
  const opener = doc.getElementById('movement-gallery-open') as HTMLButtonElement | null, gallery = doc.getElementById('movement-gallery') as HTMLDialogElement | null;
  const rows = gallery?.querySelector<HTMLElement>('[data-movements="rows"]'), status = gallery?.querySelector<HTMLElement>('[data-movements="status"]');
  const stop = gallery?.querySelector<HTMLButtonElement>('[data-movements="stop"]'), close = gallery?.querySelector<HTMLButtonElement>('[data-movements="close"]');
  const count = opener?.querySelector<HTMLElement>('[data-movements="count"]');
  if (!prompt || !question || !opener || !gallery || !rows || !status || !stop) return () => undefined;
  const host = doc.defaultView!;
  const run = (command: () => void | Promise<void>) => { void (async () => { try { await command(); } catch (error) { actions.report(error); } })(); };
  const accept = () => run(() => actions.accept()), refuse = () => run(() => actions.refuse());
  const halt = () => run(() => { if (actions.snapshot().recording) actions.stopRecording(); else actions.stopPlayback(); });
  const yes = prompt.querySelector('[data-movement="accept"]'), no = prompt.querySelector('[data-movement="refuse"]');
  yes?.addEventListener('click', accept); no?.addEventListener('click', refuse); stop.addEventListener('click', halt);
  const click = (event: Event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-movement-command]'), name = button?.dataset.movementName;
    if (!button || !name) return;
    if (button.dataset.movementCommand === 'apply') run(() => actions.apply(name));
    else if (button.dataset.movementCommand === 'broadcast') run(() => actions.broadcast(name));
    else run(() => actions.remove(name));
  };
  rows.addEventListener('click', click);

  const stills = new Map<string, readonly string[] | 'pending' | 'failed'>();
  let disposed = false, capturing = false, timer: number | undefined;
  const open = () => gallery.open;
  const show = (next: boolean) => {
    if (next && !gallery.open) gallery.show();
    if (!next && gallery.open) gallery.close();
  };
  const sync = () => {
    opener.setAttribute('aria-expanded', String(gallery.open));
    if (gallery.open && timer === undefined) timer = host.setInterval(animate, previewTickMs);
    if (!gallery.open && timer !== undefined) { host.clearInterval(timer); timer = undefined; }
    if (gallery.open) captureNext();
  };
  const flip = () => { show(!gallery.open); sync(); };
  const shut = () => { show(false); sync(); opener.focus(); };
  opener.addEventListener('click', flip);
  close?.addEventListener('click', shut);
  gallery.addEventListener('close', sync);
  // Moved by its title bar (16 December 2026); double click there puts it back. The place is kept in this browser.
  const head = gallery.querySelector<HTMLElement>('.gallery-head');
  const detachDrag = head ? attachDraggablePanel(gallery, storage, movementGalleryStorageKey, head) : () => undefined;

  /** One movement at a time, only while the gallery is open. */
  const captureNext = () => {
    if (!previews || capturing || disposed || !open()) return;
    const movement = actions.snapshot().movements.find((entry) => !stills.has(previewKey(entry)));
    if (!movement) return;
    const key = previewKey(movement);
    capturing = true; stills.set(key, 'pending'); paint();
    void previews(movement).then((images) => { stills.set(key, images.length ? images : 'failed'); }, () => { stills.set(key, 'failed'); }).finally(() => {
      capturing = false;
      if (disposed) return;
      paint(); captureNext();
    });
  };
  const started = host.performance?.now() ?? Date.now();
  const animate = () => {
    const now = (host.performance?.now() ?? Date.now()) - started;
    for (const card of rows.querySelectorAll<HTMLElement>('.movement-card')) {
      const movement = actions.snapshot().movements.find((entry) => entry.name === card.dataset.movement);
      const images = movement && stills.get(previewKey(movement));
      if (!movement || !Array.isArray(images)) continue;
      const frame = movementPreviewFrame(movement, now, images.length), image = card.querySelector('img');
      if (image && image.dataset.frame !== String(frame)) { image.src = images[frame]; image.dataset.frame = String(frame); }
      const bar = card.querySelector<HTMLElement>('.movement-progress i');
      if (bar) bar.style.width = `${(((now % movementPreviewCycle(movement)) / movementPreviewCycle(movement)) * 100).toFixed(1)}%`;
    }
  };
  /** Preview state of every card, without rebuilding them. */
  const paint = () => {
    for (const card of rows.querySelectorAll<HTMLElement>('.movement-card')) {
      const movement = actions.snapshot().movements.find((entry) => entry.name === card.dataset.movement);
      const images = movement && stills.get(previewKey(movement));
      const thumb = card.querySelector<HTMLElement>('.movement-thumb'), image = card.querySelector('img'), wait = card.querySelector<HTMLElement>('.movement-wait');
      if (!thumb || !image || !wait) continue;
      thumb.dataset.state = Array.isArray(images) ? 'ready' : images === 'failed' ? 'failed' : 'pending';
      thumb.dataset.frames = String(Array.isArray(images) ? images.length : 0);
      wait.textContent = images === 'failed' ? 'Aperçu indisponible' : 'Préparation…';
      if (Array.isArray(images) && !image.getAttribute('src')) { image.src = images[0]; image.dataset.frame = '0'; }
    }
  };

  let listed = '';
  const refresh = () => {
    const state = actions.snapshot();
    prompt.hidden = state.prompt === null;
    question.textContent = `Enregistrer le mouvement de C${state.prompt ?? state.selectedId} ?`;
    opener.hidden = !state.movements.length && !state.recording && !state.notice;
    if (opener.hidden && gallery.open) { show(false); sync(); }
    status.textContent = state.notice ?? ''; status.dataset.state = state.error ? 'error' : 'ready';
    stop.hidden = !state.recording && !state.playing;
    stop.textContent = state.recording ? 'Arrêter l’enregistrement' : 'Arrêter le mouvement';
    opener.dataset.recording = String(!!state.recording);
    // The closed gallery still shows how many movements it holds, and REC while recording.
    if (count) count.textContent = state.recording ? 'REC' : String(state.movements.length);
    for (const card of rows.querySelectorAll<HTMLElement>('.movement-card')) card.dataset.playing = String(state.playing?.name === card.dataset.movement);
    // Forget the stills of removed or re-recorded movements.
    const keys = new Set(state.movements.map(previewKey));
    for (const key of stills.keys()) if (!keys.has(key) && stills.get(key) !== 'pending') stills.delete(key);
    rows.dataset.size = movementCardSize(state.movements.length);
    // Rebuild cards only when their content changes, so keyboard focus is kept.
    const key = `${state.selectedId}|${state.movements.map(previewKey).join()}`;
    if (key !== listed) {
      listed = key;
      rows.replaceChildren(...state.movements.map((movement) => card(movement, state.selectedId)));
      for (const element of rows.querySelectorAll<HTMLElement>('.movement-card')) element.dataset.playing = String(state.playing?.name === element.dataset.movement);
      paint();
    }
    if (gallery.open) captureNext();
  };
  const card = (movement: CameraMovement, selected: number) => {
    const item = doc.createElement('li');
    item.className = 'movement-card'; item.dataset.movement = movement.name;
    const thumb = doc.createElement('div'), image = doc.createElement('img'), wait = doc.createElement('span'), progress = doc.createElement('span');
    thumb.className = 'movement-thumb'; image.alt = `Aperçu de ${movement.name}`; image.draggable = false;
    wait.className = 'movement-wait'; progress.className = 'movement-progress'; progress.append(doc.createElement('i'));
    thumb.append(image, wait, progress);
    const info = doc.createElement('p'), name = doc.createElement('b'), detail = doc.createElement('small');
    info.className = 'movement-info';
    name.textContent = movement.name;
    detail.textContent = ` C${movement.camera} · ${(movement.durationMs / 1000).toFixed(1).replace('.', ',')} s`;
    info.append(name, detail);
    const button = (command: string, label: string, title: string) => {
      const element = doc.createElement('button');
      element.type = 'button'; element.textContent = label; element.title = title; element.setAttribute('aria-label', title);
      element.dataset.movementCommand = command; element.dataset.movementName = movement.name;
      return element;
    };
    const commands = doc.createElement('div');
    commands.className = 'movement-actions';
    commands.append(button('apply', `▶ C${selected}`, `Appliquer ${movement.name} à C${selected}`),
      button('broadcast', 'Diffuser', `Diffuser C${selected} sur les écrans cibles avec ${movement.name}`), button('remove', '×', `Supprimer ${movement.name}`));
    item.append(thumb, info, commands);
    return item;
  };
  const unsubscribe = actions.subscribe(refresh);
  refresh(); sync();
  return () => {
    disposed = true;
    unsubscribe(); yes?.removeEventListener('click', accept); no?.removeEventListener('click', refuse);
    stop.removeEventListener('click', halt); rows.removeEventListener('click', click);
    opener.removeEventListener('click', flip); close?.removeEventListener('click', shut); gallery.removeEventListener('close', sync); detachDrag();
    if (timer !== undefined) host.clearInterval(timer);
    if (gallery.open) gallery.close();
    prompt.hidden = true; opener.hidden = true; rows.replaceChildren(); stills.clear();
  };
}
