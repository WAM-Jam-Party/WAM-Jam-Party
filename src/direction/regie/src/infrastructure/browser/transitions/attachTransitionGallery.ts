import { transitionCatalog } from '../../../domain/direction/transitionCatalog';
import type { AvailableTransitionMode, TransitionFamily } from '../../../domain/direction/transitionCatalog';
import type { PanelButtonId } from '../../../domain/direction/panelLayout';
import type { DirectorPanelModel } from '../../../application/presentation/directorPanelModel';

/** Panel commands used by the gallery; the panel keeps every rule (travel order, durations, refusals). */
export interface TransitionGalleryActions {
  transitionMode(): AvailableTransitionMode;
  selectTransition(mode: AvailableTransitionMode): void;
  /** Effect chosen for the selected camera, or null. */
  selectedEffect(): AvailableTransitionMode | null;
  /** Second click on the chosen effect: the selected camera has no effect any more (direct cut). */
  clearTransition(): void;
  effectCameraId(): number;
  activate(id: PanelButtonId): Promise<void>;
  model(): DirectorPanelModel;
}

const families: readonly TransitionFamily[] = ['Essentiels', 'Grilles', 'Graphiques', 'Trajet'];
/** Settings of the chosen effect, in display order; the panel model decides which ones apply. */
const settingGroups: readonly { title: string; ids: readonly PanelButtonId[] }[] = [
  { title: 'Réglages', ids: ['duration-minus', 'duration-plus', 'wipe-direction', 'grid-size', 'grid-strength', 'seed-minus', 'seed-plus', 'travel-point', 'travel-add', 'travel-remove', 'travel-axis', 'travel-minus', 'travel-plus', 'travel-back'] },
  { title: 'Séquence', ids: ['sequence-page', 'sequence-mode', 'sequence-order', 'delay-minus', 'delay-plus'] },
  { title: 'Passage en cours', ids: ['cancel-transition', 'travel-cancel', 'sequence-cancel'] },
];
/** Grid passages show their cells: strips for the cubes, a 4 × 2 grid for the others. */
const tiles: Partial<Record<AvailableTransitionMode, number>> = { 'rolling-cubes': 4, mosaic: 8, 'grid-morph': 8 };
/** Shuffled reveal order of the mosaic cells (stable, like a fixed seed). */
const mosaicOrder = [5, 2, 7, 0, 3, 6, 1, 4];
const oneLine = (text: string) => text.replaceAll('\n', ' · ');

/** Real stills of the passage: A = source of the reference screen, B = selected camera. */
export interface GalleryShots { a: { label: string; url: string | null }; b: { label: string; url: string | null } }

function element<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className?: string, text?: string) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Small looping animation of camera A becoming camera B, drawn in CSS (no video, no scene pass). */
function thumbnail(doc: Document, mode: AvailableTransitionMode) {
  const thumb = element(doc, 'span', 'effect-thumb');
  thumb.dataset.effect = mode;
  thumb.setAttribute('aria-hidden', 'true');
  const a = element(doc, 'span', 'thumb-a'), b = element(doc, 'span', 'thumb-b');
  a.append(element(doc, 'b', undefined, 'A')); b.append(element(doc, 'b', undefined, 'B'));
  thumb.append(a);
  const count = tiles[mode];
  if (count) {
    const grid = element(doc, 'span', 'thumb-tiles');
    for (let i = 0; i < count; i++) {
      const tile = element(doc, 'i');
      tile.style.setProperty('--i', String(mode === 'mosaic' ? mosaicOrder[i] : i));
      tile.style.setProperty('--x', String(count === 4 ? i : i % 4));
      tile.style.setProperty('--y', String(count === 4 ? 0 : Math.floor(i / 4)));
      grid.append(tile);
    }
    thumb.append(grid);
  } else thumb.append(b);
  if (mode === 'virtual-travel' || mode === 'drone-spiral') thumb.append(element(doc, 'span', 'thumb-camera'));
  return thumb;
}

/**
 * "Effets de transition" button and its side gallery, which replaces the TRANSITIONS page of the 3D panel:
 * every effect with an animated preview, then the settings of the chosen one (duration, direction,
 * grid, travel points, sequence) and ANNULER TRANSITION. Non-modal: cameras and DIFFUSER stay reachable.
 * Its open state is the panel's transition page, so the panel stays the single source of truth.
 */
export function attachTransitionGallery(doc: Document, actions: TransitionGalleryActions): { refresh(): void; setShots(shots: GalleryShots | null): void; dispose(): void } {
  const opener = doc.getElementById('transition-gallery-open') as HTMLButtonElement | null;
  const dialog = doc.getElementById('transition-gallery') as HTMLDialogElement | null;
  const content = dialog?.querySelector<HTMLElement>('[data-gallery="families"]');
  const settings = dialog?.querySelector<HTMLElement>('[data-gallery="settings"]');
  if (!opener || !dialog || !content || !settings) return { refresh: () => undefined, setShots: () => undefined, dispose: () => undefined };
  const current = opener.querySelector<HTMLElement>('[data-gallery="current"]');
  const status = dialog.querySelector<HTMLElement>('[data-gallery="status"]');
  const message = dialog.querySelector<HTMLElement>('[data-gallery="message"]');
  const cameraLine = dialog.querySelector<HTMLElement>('[data-gallery="camera"]');
  const attached = dialog.querySelector<HTMLElement>('[data-gallery="attached"]');
  const cards = new Map<AvailableTransitionMode, HTMLButtonElement>();
  const commands = new Map<PanelButtonId, HTMLButtonElement>();
  const groups: { section: HTMLElement; ids: readonly PanelButtonId[] }[] = [];

  settings.replaceChildren();
  for (const group of settingGroups) {
    const section = element(doc, 'div', 'gallery-settings-group');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', group.title);
    for (const id of group.ids) {
      const button = element(doc, 'button', 'gallery-command');
      button.type = 'button';
      button.dataset.panelCommand = id;
      button.addEventListener('click', () => { void actions.activate(id); });
      commands.set(id, button);
      section.append(button);
    }
    groups.push({ section, ids: group.ids });
    settings.append(section);
  }

  content.replaceChildren();
  for (const family of families) {
    const section = element(doc, 'section', 'effect-family');
    const heading = element(doc, 'h3', undefined, family);
    heading.id = `effect-family-${family.toLowerCase()}`;
    const grid = element(doc, 'div', 'effect-grid');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-labelledby', heading.id);
    for (const entry of transitionCatalog.filter((item) => item.family === family)) {
      const card = element(doc, 'button', 'effect-card');
      card.type = 'button';
      card.dataset.transitionMode = entry.mode;
      card.title = entry.description;
      card.setAttribute('aria-label', `${entry.name} : ${entry.description}`);
      card.append(thumbnail(doc, entry.mode), element(doc, 'span', 'effect-name', entry.name), element(doc, 'span', 'effect-badge', 'Choisi'));
      card.addEventListener('click', () => { if (actions.selectedEffect() === entry.mode) actions.clearTransition(); else actions.selectTransition(entry.mode); });
      cards.set(entry.mode, card);
      grid.append(card);
    }
    section.append(heading, grid);
    content.append(section);
  }

  const refresh = () => {
    const model = actions.model(), mode = actions.selectedEffect();
    for (const [entry, card] of cards) card.setAttribute('aria-pressed', String(entry === mode));
    if (current) current.textContent = transitionCatalog.find((entry) => entry.mode === mode)?.name ?? 'Aucun';
    if (status) status.textContent = mode ? model.transitionLabel : 'Aucun effet choisi';
    const camera = actions.effectCameraId(), effect = model.cameraEffects?.find((entry) => entry.camera === camera);
    if (cameraLine) cameraLine.textContent = effect ? `Effet de C${camera} : ${effect.name}. Cliquer de nouveau dessus pour l’enlever.` : `C${camera} passera à l’écran par une coupe directe. Cliquer un effet pour le choisir.`;
    if (attached) {
      // The selected camera has its own line above.
      const others = (model.cameraEffects ?? []).filter((entry) => entry.camera !== camera);
      attached.textContent = others.length ? `Autres caméras : ${others.map((entry) => `C${entry.camera} ${entry.name}`).join(' · ')}` : '';
    }
    if (message) { message.textContent = oneLine(model.transitionMessage); message.dataset.state = model.error ? 'error' : 'ready'; }
    const states = new Map(model.buttons.map((button) => [button.id, button]));
    for (const [id, button] of commands) {
      const state = states.get(id);
      button.hidden = !state?.visible;
      if (!state) continue;
      button.textContent = oneLine([state.label, state.detail].filter(Boolean).join('\n'));
      // Disabled commands stay focusable and explain their reason when pressed, as on the 3D panel.
      button.setAttribute('aria-disabled', String(!state.enabled));
      button.title = state.reason;
    }
    for (const group of groups) group.section.hidden = group.ids.every((id) => commands.get(id)!.hidden);
    opener.setAttribute('aria-expanded', String(model.transitionPage));
    if (model.transitionPage && !dialog.open) dialog.show();
    if (!model.transitionPage && dialog.open) dialog.close();
  };
  const toggle = async () => {
    await actions.activate('transition-page');
    if (actions.model().transitionPage) cards.get(actions.transitionMode())?.focus();
  };
  const openerClick = () => { void toggle(); };
  const close = () => { if (actions.model().transitionPage) void actions.activate('transition-page'); };
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    // Escape closes the gallery only; camera editing keeps its own Escape outside it.
    event.preventDefault(); event.stopPropagation();
    close(); opener.focus();
  };
  const closeButton = dialog.querySelector<HTMLButtonElement>('[data-gallery="close"]');
  opener.addEventListener('click', openerClick);
  closeButton?.addEventListener('click', close);
  dialog.addEventListener('keydown', key);
  dialog.addEventListener('close', close);
  opener.hidden = false;
  refresh();
  const setShots = (shots: GalleryShots | null) => {
    dialog.classList.toggle('has-shots', !!shots);
    for (const [key, shot] of [['a', shots?.a], ['b', shots?.b]] as const) {
      // CSS url() of a data URL produced locally by the renderer (no external resource).
      if (shot?.url) dialog.style.setProperty(`--shot-${key}`, `url("${shot.url}")`); else dialog.style.removeProperty(`--shot-${key}`);
      for (const letter of dialog.querySelectorAll<HTMLElement>(`.thumb-${key} b`)) letter.textContent = shot?.label ?? key.toUpperCase();
    }
  };
  return {
    refresh, setShots,
    dispose() {
      opener.removeEventListener('click', openerClick);
      closeButton?.removeEventListener('click', close);
      dialog.removeEventListener('keydown', key);
      dialog.removeEventListener('close', close);
      if (dialog.open) dialog.close();
      opener.hidden = true;
    },
  };
}
