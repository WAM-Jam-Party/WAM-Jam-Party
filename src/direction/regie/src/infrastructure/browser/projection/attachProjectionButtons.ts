import { isProjectionCommand, runProjectionCommand } from '../../../domain/projection/projectionCommands';
import type { ProjectionFramingActions } from '../../../domain/projection/projectionCommands';
import type { ProjectionOutputActions } from '../../../application/commands/directorPanel';
import { isProjectionPending, isPublic } from '../../../domain/projection/projectionSession';
import type { ProjectionSession } from '../../../domain/projection/projectionSession';
import { physicalConnectionHelp } from '../../../domain/projection/projectionCapabilities';
import { profileLabel } from '../../../domain/projection/projectionRecovery';
import type { ProjectionProfile } from '../../../domain/rendering/projectionBudget';

/** Projection profile choice (T24), independent of the concert screens' « Qualité vidéo ». */
export interface ProjectionProfileActions {
  snapshot(): { readonly profile: ProjectionProfile; readonly profileChanging: boolean };
  setProfile(name: string): Promise<unknown>;
  subscribe(listener: () => void): () => void;
}

/**
 * Keyboard-accessible companions of the spatial PROJECTION page: native buttons with labels and visible
 * focus, activated by click, Enter or Space. No global shortcut: input fields keep their keys.
 */
export function attachProjectionButtons(document: Document, actions: ProjectionFramingActions & { subscribe(listener: () => void): () => void }, outputs?: ProjectionOutputActions, profiles?: ProjectionProfileActions): () => void {
  const group = document.getElementById('projection-controls');
  const buttons = [...group?.querySelectorAll<HTMLButtonElement>('button[data-projection-command]') ?? []];
  const click = (event: Event) => {
    const command = (event.currentTarget as HTMLButtonElement).dataset.projectionCommand ?? '';
    if (isProjectionCommand(command)) runProjectionCommand(actions, command);
  };
  const speed = buttons.find((button) => button.dataset.projectionCommand === 'speed');
  const refresh = () => {
    if (!speed) return;
    const slow = actions.snapshot().slow;
    speed.setAttribute('aria-pressed', String(slow));
    speed.textContent = slow ? 'Vitesse : lente' : 'Vitesse : normale';
  };
  buttons.forEach((button) => button.addEventListener('click', click));
  const next = document.querySelector<HTMLButtonElement>('[data-projection-output="next"]');
  const toggle = document.querySelector<HTMLButtonElement>('[data-projection-output="toggle"]');
  const status = document.getElementById('projection-output-status');
  const help = document.getElementById('projection-connection-help');
  if (help) help.textContent = physicalConnectionHelp;
  const onNext = () => { void outputs?.next(); };
  // Called directly from the click: the output window opens within the user's activation.
  const onToggle = () => { void outputs?.toggle(); };
  const refreshOutputs = () => {
    if (!outputs) return;
    const state = outputs.snapshot(), session = (actions.snapshot() as { session?: ProjectionSession }).session;
    const active = !!session && (isPublic(session) || isProjectionPending(session) || session.phase === 'interrupted');
    if (next) next.textContent = state.detecting ? 'Détection…' : `Sortie : ${state.selected.label.toLowerCase()}`;
    if (toggle) { toggle.textContent = active ? 'Arrêter la projection' : 'Projeter'; toggle.setAttribute('aria-pressed', String(active)); }
    if (status) status.textContent = state.availability?.message ?? 'Écrans externes non détectés : choisir « Sortie » pour lancer la détection.';
  };
  const profile = document.querySelector<HTMLButtonElement>('[data-projection-profile]');
  const refreshProfile = () => {
    if (!profile || !profiles) return;
    const state = profiles.snapshot();
    // Short visible label on the output row (the side panel must not grow over the 3D scene); full name for assistive tech.
    const full = state.profileChanging ? 'Profil de projection : changement en cours' : `Profil de projection : ${profileLabel(state.profile)}`;
    profile.textContent = state.profileChanging ? 'Profil…' : `Profil : ${state.profile.height}p`;
    profile.setAttribute('aria-label', full);
    profile.title = full;
    profile.setAttribute('aria-pressed', String(state.profile.name === 'reduced'));
    profile.disabled = state.profileChanging;
  };
  const onProfile = () => { if (profiles) void profiles.setProfile(profiles.snapshot().profile.name === 'standard' ? 'reduced' : 'standard'); };
  if (profile) profile.hidden = !profiles;
  profile?.addEventListener('click', onProfile);
  next?.addEventListener('click', onNext);
  toggle?.addEventListener('click', onToggle);
  const unsubscribe = actions.subscribe(() => { refresh(); refreshOutputs(); refreshProfile(); });
  const unsubscribeOutputs = outputs?.subscribe(refreshOutputs) ?? (() => undefined);
  const unsubscribeProfiles = profiles?.subscribe(refreshProfile) ?? (() => undefined);
  refresh(); refreshOutputs(); refreshProfile();
  return () => {
    unsubscribe(); unsubscribeOutputs(); unsubscribeProfiles();
    profile?.removeEventListener('click', onProfile);
    next?.removeEventListener('click', onNext); toggle?.removeEventListener('click', onToggle);
    buttons.forEach((button) => button.removeEventListener('click', click));
  };
}
