import type { CameraSnapshot } from '../../domain/cameras/cameraRegistry';
import type { DirectorSnapshot } from '../commands/routingDirector';
import type { EditingSnapshot } from '../commands/cameraEditor';
import { galleryCommandIds, panelButtonsFor, sideBoardButtons } from '../../domain/direction/panelLayout';
import { routedScreens } from '../../domain/direction/screenRouting';
import { screenKeyName } from '../../domain/screens/addedScreen';
import { screenOrderFor } from '../../domain/direction/screenSequence';
import type { PanelButtonId } from '../../domain/direction/panelLayout';
import { transitionNames, wipeNames } from '../../domain/direction/basicTransitions';
import { durationRange, transitionSettings } from '../../domain/direction/transitionDefinition';
import { isGridTransition } from '../../domain/direction/gridTransitions';
import { hasGraphicSettings } from '../../domain/direction/graphicTransitions';
import type { PreviewStatus } from '../ports/preview';
import { previewLabel } from './previewPanelModel';
import { sequencePanelModel } from './sequencePanelModel';
import type { ProjectionSnapshot } from '../commands/projectionController';
import type { ProjectionOutputsSnapshot } from '../commands/projectionOutputs';
import { isProjectionPending, isPublic } from '../../domain/projection/projectionSession';
import { projectionLabel } from './projectionPanelModel';
import { isProjectionCommand, projectionCommandLabels } from '../../domain/projection/projectionCommands';
import type { ReceiverLinkSnapshot } from '../commands/receiverDestination';
import { sliderFraction } from '../../domain/direction/panelSlider';
import { framingRefusal } from '../../domain/projection/projectionSource';

export interface PanelButtonState { id: PanelButtonId; label: string; detail: string; enabled: boolean; selected: boolean; onAir: boolean; reason: string; visible: boolean; /** False for the passage commands, shown in the HTML effect gallery. */ onPanel: boolean; /** Thumb position (0–1) of a slider key. */ slider?: number }
export interface DirectorPanelModel {
  buttons: PanelButtonState[];
  selected: string;
  routes: string[];
  message: string;
  error: boolean;
  helpVisible: boolean;
  transitionPage: boolean;
  projectionPage: boolean;
  travelPage: boolean;
  sequencePage: boolean;
  transitionLabel: string;
  /** False while the selected camera has no chosen effect (direct cut). */
  effectChosen?: boolean;
  /** Passage status for the effect gallery (error first). */
  transitionMessage: string;
  /** Effects attached to cameras from the gallery (set by the panel commands). */
  cameraEffects?: readonly { camera: number; name: string }[];
  previewLabel: string;
  projectionLabel: string;
}
const spiralReason = 'La spirale se joue en même temps sur tous les écrans cibles.';
const milliseconds = (value: number) => String(value).replace(/(\d)(\d{3})$/, '$1 $2');
export function directorPanelModel(cameras: CameraSnapshot, direction: DirectorSnapshot, editing: EditingSnapshot, helpVisible: boolean, commandError: string | null, paused?: boolean, transitionPage = false, parametersPage = false, preview?: PreviewStatus, travelEditor = { point: 0, axis: 0 }, sequencePage = false, projection?: ProjectionSnapshot, projectionPage = false, outputs?: ProjectionOutputsSnapshot, receiver?: ReceiverLinkSnapshot, sideBoards = true, effectChosen = true): DirectorPanelModel {
  const camera = cameras.cameras.find((entry) => entry.id === cameras.selectedId)!;
  const targets = direction.targets.join(', ') || 'aucune';
  const settings = direction.settings ?? transitionSettings();
  const transition = direction.transition;
  const busy = direction.pending !== null;
  sequencePage = sequencePage && transitionPage;
  const sequence = sequencePanelModel(direction);
  const travel = settings.mode === 'virtual-travel', travelPage = transitionPage && parametersPage && travel && !sequencePage;
  const pointIndex = Math.min(travelEditor.point, Math.max(0, settings.waypoints.length - 1)), point = settings.waypoints[pointIndex];
  const axis = ['X', 'Y', 'Z'][travelEditor.axis], coordinate = point?.[travelEditor.axis];
  const names: Partial<Record<PanelButtonId, string>> = { all: 'TOUS LES ÉCRANS', broadcast: 'DIFFUSER', move: 'DÉPLACER', rotate: 'ORIENTER', 'fov-slider': 'FOV', aim: 'VISER LA SCÈNE', reset: 'RÉINITIALISER', aids: cameras.aidsVisible ? 'AIDES : OUI' : 'AIDES : NON', pause: paused === true ? 'REPRENDRE' : 'PAUSE', home: 'VUE RÉGIE (R)', help: helpVisible ? 'FERMER L’AIDE' : 'AIDE' };
  // Screens present (built-in three, then those added by other code): one ÉCRANS CIBLES key and one route line each.
  const screens = routedScreens(direction.routes), screenName = (id: number) => direction.screens?.find((screen) => screen.id === id)?.name;
  const buttons = panelButtonsFor(screens).map(({ id }): PanelButtonState => {
    let label = names[id] ?? '', detail = '', selected = false, onAir = false, reason = '', slider: number | undefined;
    if (id.startsWith('camera-')) {
      const number = Number(id.slice(7));
      label = String(number); selected = cameras.selectedId === number; onAir = Object.values(direction.routes).includes(number as typeof camera.id);
      detail = [selected ? 'SÉLECTION' : '', onAir ? 'EN DIFFUSION' : ''].filter(Boolean).join('\n');
      if (!cameras.cameras.some((entry) => entry.id === number)) reason = `C${number} supprimée.`;
    } else if (id.startsWith('screen-')) {
      const number = Number(id.slice(7));
      selected = direction.targets.includes(number);
      label = `${selected ? '✓ ' : ''}${number}`; detail = screenKeyName(number, screenName(number) ?? ['GAUCHE', 'DROITE', 'CENTRE'][number - 1]);
    }
    if (id === 'move') selected = editing.mode === 'move';
    if (id === 'rotate') selected = editing.mode === 'rotate';
    if (id === 'aids') selected = cameras.aidsVisible;
    if (id === 'help') selected = helpVisible;
    if (id === 'broadcast') reason = busy ? `Préparation de C${direction.pending}…` : editing.dragging ? 'Terminer le geste avant de diffuser.' : direction.targets.length === 0 ? 'Choisir au moins un écran.' : '';
    if (id === 'broadcast' && direction.qualityPending) reason = 'Attendre la fin du changement de qualité.';
    if (id.startsWith('preview-')) {
      label = id === 'preview-toggle' ? preview?.enabled ? 'MASQUER L’APERÇU' : 'PRÉVISUALISER' : id === 'preview-test' ? 'TESTER L’EFFET' : 'ARRÊTER LE TEST';
      selected = id === 'preview-toggle' && !!preview?.enabled;
      reason = !preview ? 'Prévisualisation indisponible.' : busy || direction.qualityPending ? 'Aperçu suspendu pendant la diffusion ou le changement de qualité.'
        : id === 'preview-test' ? editing.dragging ? 'Terminer le geste avant de tester.' : !direction.targets.length ? 'Choisir un écran cible pour tester l’effet.' : preview.phase === 'testing' ? 'Un test est déjà en cours.' : preview.phase === 'preparing' ? 'Attendre la préparation de l’aperçu.' : ''
        : id === 'preview-cancel' && preview.phase !== 'testing' ? 'Aucun test en cours.' : '';
    }
    if (id === 'projection-preview') {
      label = projection?.session.preview ? 'MASQUER L’APERÇU PROJECTION' : 'APERÇU PROJECTION';
      selected = !!projection?.session.preview;
      reason = projection ? '' : 'Projection indisponible.';
    }
    const effectControl = ['transition-prev', 'transition-next', 'duration-minus', 'duration-plus'].includes(id);
    const parameterControl = ['grid-size', 'grid-strength', 'seed-minus', 'seed-plus'].includes(id);
    const travelControl = id.startsWith('travel-');
    const sequenceControl = id.startsWith('sequence-') || id.startsWith('delay-');
    const transitionControl = effectControl || parameterControl || travelControl || sequenceControl || ['wipe-direction', 'cancel-transition'].includes(id);
    const editControl = ['move', 'rotate', 'fov-slider', 'aim', 'reset', 'aids', 'pause'].includes(id);
    // The gallery (transition page) no longer shares the 3D panel: editing controls stay in place while it is open.
    let visible = transitionControl ? transitionPage : true;
    if (effectControl && parametersPage || parameterControl && !parametersPage) visible = false;
    if (travelControl) visible = travelPage;
    if (travelPage && (parameterControl || id === 'wipe-direction' || id === 'cancel-transition')) visible = false;
    if (sequencePage && transitionControl) visible = false;
    if (sequenceControl) visible = transitionPage && (id === 'sequence-page' || sequencePage);
    if (id === 'sequence-page') { label = sequencePage ? 'EFFETS' : 'SÉQUENCE'; /* Names the page to open: never highlighted as active. */ }
    if (editControl && projectionPage) visible = false;
    if (id === 'projection-output') {
      label = 'SORTIE';
      detail = !outputs ? '' : outputs.detecting ? 'DÉTECTION…' : outputs.availability?.status === 'permission-needed' || outputs.availability === null ? `${outputs.selected.label} · DÉTECTER` : outputs.selected.label;
      reason = !outputs || !projection ? 'Projection indisponible.' : outputs.detecting ? 'Détection des écrans en cours.' : '';
    }
    if (id === 'projection-start') {
      const session = projection?.session, active = !!session && (isPublic(session) || isProjectionPending(session) || session.phase === 'interrupted');
      label = active ? 'ARRÊTER' : 'PROJETER'; detail = active ? 'LA PROJECTION' : ''; onAir = !!session && isPublic(session); selected = active;
      reason = !outputs || !projection ? 'Projection indisponible.' : '';
    }
    if (id === 'projection-receiver' || id === 'projection-reject') {
      // Receiver keys appear with the APPAREIL RÉSEAU output or an open receiver session.
      visible = !!receiver && (receiver.phase !== 'idle' || outputs?.selected.kind === 'receiver');
      const open = !!receiver && receiver.phase !== 'idle' && receiver.phase !== 'opening';
      if (id === 'projection-receiver') {
        label = receiver?.candidate ? 'AUTORISER' : 'NOUVEAU CODE'; detail = receiver?.candidate ? 'L’APPAREIL' : receiver?.code ? `CODE ${receiver.code}` : '';
        selected = !!receiver?.candidate;
        reason = !open ? 'Aucune session de réception : PROJETER sur APPAREIL RÉSEAU.' : '';
      } else {
        label = 'REFUSER'; detail = receiver?.candidate ? 'L’APPAREIL' : '';
        reason = !open ? 'Aucune session de réception : PROJETER sur APPAREIL RÉSEAU.' : !receiver?.candidate ? 'Aucun appareil en attente d’autorisation.' : '';
      }
    }
    // Names the page shown below (16 December 2026, at the user's request): PROJECTION over the framing keys, highlighted.
    if (id === 'projection-page') { label = projectionPage ? 'PROJECTION' : 'ÉDITION'; selected = projectionPage; reason = projection ? '' : 'Projection indisponible.'; }
    const framingCommand = id.startsWith('projection-') ? id.slice(11) : '';
    if (isProjectionCommand(framingCommand)) {
      visible = projectionPage; label = projectionCommandLabels[framingCommand];
      if (framingCommand === 'speed') { detail = projection?.slow ? 'LENTE' : 'NORMALE'; selected = !!projection?.slow; }
      if (framingCommand === 'general') detail = 'GÉNÉRALE';
      if (framingCommand === 'target-forward') detail = 'AVANT';
      if (framingCommand === 'target-back') detail = 'ARRIÈRE';
      reason = projection ? '' : 'Projection indisponible.';
    }
    if (id === 'projection-zoom') {
      const fov = projection?.goalFovDegrees ?? projection?.framing.fovDegrees;
      visible = projectionPage; label = 'ZOOM';
      if (fov !== undefined) { detail = `FOV ${Math.round(fov)}°`; slider = sliderFraction('projection-zoom', fov); }
      reason = !projection ? 'Projection indisponible.' : framingRefusal(projection.source) ?? '';
    }
    if (id === 'sequence-mode') { label = settings.order === 'staggered' ? 'MODE DÉCALÉ' : 'MODE SIMULTANÉ'; selected = settings.order === 'staggered'; if (travel) reason = 'Les trajets imposent une séquence successive.'; if (settings.mode === 'drone-spiral') reason = spiralReason; }
    if (id === 'sequence-order') { label = 'ORDRE DES ÉCRANS'; detail = screenOrderFor(settings.screenOrder, screens).join(' → '); if (settings.mode === 'drone-spiral') reason = spiralReason; else if (settings.order === 'simultaneous') reason = 'Ordre utilisé en mode décalé.'; }
    if (id === 'delay-minus' || id === 'delay-plus') {
      label = id === 'delay-plus' ? 'DÉLAI + 100 ms' : 'DÉLAI − 100 ms'; detail = `${settings.delayMs} ms`;
      reason = settings.mode === 'drone-spiral' ? spiralReason : settings.order === 'simultaneous' ? 'Délai utilisé en mode décalé.' : id === 'delay-minus' && settings.delayMs === 0 ? 'Délai minimum : 0 ms.' : id === 'delay-plus' && settings.delayMs === 1000 ? 'Délai maximum : 1 000 ms.' : '';
    }
    if (id === 'sequence-cancel') { label = 'ANNULER TRANSITION'; if (!busy) reason = 'Aucune transition en cours.'; }
    if (id === 'transition-page') { label = transitionPage ? 'ÉDITION' : 'TRANSITIONS'; selected = transitionPage; }
    if (id === 'transition-prev') label = 'EFFET PRÉCÉDENT';
    if (id === 'transition-next') label = 'EFFET SUIVANT';
    if (id === 'duration-minus' || id === 'duration-plus') {
      label = id === 'duration-minus' ? 'DURÉE −' : 'DURÉE +';
      if (settings.mode === 'cut') reason = effectChosen ? 'La coupe est instantanée.' : 'Choisir d’abord un effet.';
      else if (id === 'duration-minus' && settings.durationMs <= durationRange(settings.mode).min) reason = `Durée minimum : ${milliseconds(durationRange(settings.mode).min)} ms.`;
      else if (id === 'duration-plus' && settings.durationMs >= durationRange(settings.mode).max) reason = `Durée maximum : ${milliseconds(durationRange(settings.mode).max)} ms.`;
    }
    if (id === 'wipe-direction') {
      label = isGridTransition(settings.mode) || hasGraphicSettings(settings.mode) ? parametersPage ? 'RETOUR EFFETS' : isGridTransition(settings.mode) ? 'RÉGLAGES GRILLE' : 'RÉGLAGES EFFET' : 'DIRECTION';
      if (travel) { label = 'POINTS DU TRAJET'; detail = `${settings.waypoints.length} / 3 points`; }
      else if (settings.mode === 'wipe') detail = wipeNames[settings.parameters.direction];
      else if (!isGridTransition(settings.mode) && !hasGraphicSettings(settings.mode)) reason = settings.mode === 'cut' ? effectChosen ? 'La coupe n’a pas de réglage.' : 'Choisir d’abord un effet.' : settings.mode === 'dissolve' || settings.mode === 'dip-black' || settings.mode === 'split' || settings.mode === 'drone-spiral' ? 'Seule la durée se règle pour cet effet.' : 'Aucun réglage supplémentaire pour cet effet.';
    }
    if (id === 'grid-size') {
      label = settings.mode === 'glitch' ? 'BANDES' : settings.mode === 'luma-wipe' ? 'DÉTAIL DU MASQUE' : 'GRILLE';
      detail = settings.mode === 'glitch' ? String(settings.parameters.rows) : `${settings.parameters.columns} × ${settings.parameters.rows}`;
      if (settings.mode === 'zoom') reason = 'Le zoom utilise seulement son amplitude.';
    }
    if (id === 'grid-strength') {
      label = settings.mode === 'rolling-cubes' ? 'RELIEF' : settings.mode === 'luma-wipe' ? 'DOUCEUR' : 'AMPLITUDE'; detail = `${Math.round(settings.parameters.strength * 100)} %`;
      if (settings.mode === 'mosaic') reason = 'La mosaïque utilise seulement la grille et la graine.';
    }
    if (id === 'seed-minus' || id === 'seed-plus') {
      label = id === 'seed-minus' ? 'GRAINE −' : 'GRAINE +'; detail = String(settings.parameters.seed);
      if (settings.mode === 'zoom') reason = 'Le zoom est indépendant de la graine.';
      if (id === 'seed-minus' && settings.parameters.seed === 0 || id === 'seed-plus' && settings.parameters.seed === 0xffffffff) reason = 'Limite de graine atteinte.';
    }
    if (id === 'cancel-transition') { label = 'ANNULER TRANSITION'; if (!busy) reason = 'Aucune transition en cours.'; }
    if (travelControl) {
      const labels: Record<string, string> = { 'travel-point': 'POINT SUIVANT', 'travel-add': 'AJOUTER UN POINT', 'travel-remove': 'SUPPRIMER POINT', 'travel-axis': `AXE ${axis}`,
        'travel-minus': `${axis} − 0,5 m`, 'travel-plus': `${axis} + 0,5 m`, 'travel-back': 'RETOUR EFFETS', 'travel-cancel': 'ANNULER TRANSITION' };
      label = labels[id];
      if (id === 'travel-point') { detail = point ? `${pointIndex + 1} / ${settings.waypoints.length}` : 'Trajet direct'; if (settings.waypoints.length < 2) reason = 'Ajouter au moins deux points pour changer de point.'; }
      if (id === 'travel-add' && settings.waypoints.length >= 3) reason = 'Trois points au maximum.';
      if (['travel-remove', 'travel-axis', 'travel-minus', 'travel-plus'].includes(id) && !point) reason = 'Ajouter un point de passage.';
      if (['travel-axis', 'travel-minus', 'travel-plus'].includes(id) && point) detail = `${axis} : ${coordinate!.toFixed(2)} m`;
      if (id === 'travel-minus' && coordinate! <= [-35, 0.5, -35][travelEditor.axis] || id === 'travel-plus' && coordinate! >= [35, 25, 25][travelEditor.axis]) reason = 'Limite spatiale atteinte.';
      if (id === 'travel-cancel' && !busy) reason = 'Aucune transition en cours.';
    }
    if (id === 'pause') {
      selected = paused === true;
      if (paused === undefined) reason = 'Animations indisponibles.';
    }
    if (id === 'fov-slider') { label = `FOV ${camera.fovDegrees}°`; slider = sliderFraction('fov-slider', camera.fovDegrees); }
    if (editing.locked && ['move', 'rotate', 'fov-slider', 'aim', 'reset'].includes(id)) reason = 'Caméra participante verrouillée pendant le passage.';
    if (id.startsWith('camera-') && busy && transition?.plan?.participants.includes(Number(id.slice(7)) as typeof camera.id)) {
      onAir = true; detail = [selected ? 'SÉLECTION' : '', 'EN TRANSITION'].filter(Boolean).join('\n');
    }
    visible = !!visible && (sideBoards || !sideBoardButtons.includes(id));
    return { id, label, detail, selected, onAir, reason, enabled: !reason, visible, onPanel: !galleryCommandIds.has(id), ...(slider === undefined ? {} : { slider }) };
  });
  const error = commandError ?? editing.error ?? direction.error ?? preview?.error;
  // Nothing would change on air: say so instead of announcing a broadcast.
  const alreadyShown = direction.targets.length > 0 && settings.mode !== 'drone-spiral' && direction.targets.every((id) => direction.routes[id] === camera.id);
  const passing = transition?.phase === 'transitioning' || transition?.phase === 'presenting';
  const activity = busy && passing ? `${transition!.plan!.steps.map((step) => `${step.from === null ? 'Sans signal' : `C${step.from}`} → C${transition!.plan!.destination}`).filter((line, index, array) => array.indexOf(line) === index).join(', ')} : ${Math.round((transition!.frame?.progress ?? 0) * 100)} %`
    : busy ? `Préparation de C${direction.pending}…` : transition?.phase === 'cancelled' ? 'Transition annulée · Direct restauré.' : editing.dragging ? 'Geste en cours · Échap annule.' : editing.mode ? `${editing.mode === 'move' ? 'Déplacement monde' : 'Rotation locale'} · Échap quitte.` : alreadyShown ? `C${camera.id} est déjà sur ${direction.targets.length > 1 ? 'les écrans cibles' : 'l’écran cible'}.` : `Prêt à diffuser C${camera.id}.`;
  // Passage status, also shown in the effect gallery while the 3D panel may display the projection page.
  const transitionMessage = sequencePage ? busy ? `${sequence.progress || activity}\nAffectations mises à jour à la fin` : `${transition?.phase === 'cancelled' ? 'Transition annulée · Direct restauré.\n' : ''}${sequence.prepared}`
    : `${activity}${travel ? `\n${direction.targets.length > 1 ? 'Trajets successifs' : 'Trajet'} · ${settings.durationMs} ms${travelPage ? ` · Point ${point ? pointIndex + 1 : 0}/${settings.waypoints.length}` : ''}` : ''}\nCibles : ${targets}${paused ? ' · Concert en pause' : ''}`;
  return {
    buttons, selected: `Sélection : C${camera.id} · FOV ${camera.fovDegrees}°`,
    transitionPage, projectionPage, travelPage, sequencePage, transitionLabel: `${transitionNames[settings.mode] ?? settings.mode} · ${settings.mode === 'cut' ? 'instantanée' : `${settings.durationMs} ms`}${direction.targets.length > 1 ? ` · ${travel ? 'Séquentiel' : sequence.effective}` : ''}`,
    previewLabel: previewLabel(preview),
    projectionLabel: sideBoards ? projectionLabel(projection) : projectionLabel(projection).replace('Aperçu général désactivé\n', ''),
    routes: screens.map((id) => `Écran ${id} ← ${direction.routes[id] === null ? 'Sans signal' : `C${direction.routes[id]}`}`),
    message: error ?? (projectionPage ? projectionMessage(projection, targets, sideBoards, outputs, receiver) : transitionMessage), transitionMessage: error ?? transitionMessage, error: !!error, helpVisible,
  };
}

/** Receiver line of the PROJECTION page: address and code to type, or the receiver's own notice. */
export function receiverLine(receiver: ReceiverLinkSnapshot | undefined): string | null {
  if (!receiver || receiver.phase === 'idle') return null;
  if (receiver.candidate) return 'Appareil en attente : AUTORISER ou REFUSER';
  if (receiver.code) return `Appareil : ${receiver.addresses[0] ?? 'adresse inconnue'} · code ${receiver.code} (${receiver.remainingSeconds} s)`;
  return receiver.notice;
}

function projectionMessage(projection: ProjectionSnapshot | undefined, targets: string, sideBoards: boolean, outputs?: ProjectionOutputsSnapshot, receiver?: ReceiverLinkSnapshot): string {
  if (!projection) return 'Projection indisponible.';
  const live = projection.witness === 'En projection' ? ' · mouvements visibles en direct' : '';
  const idle = !isPublic(projection.session) && !isProjectionPending(projection.session) && outputs?.availability && outputs.availability.status !== 'screens-available' ? ` · ${outputs.availability.message}` : '';
  const first = projection.notice ?? projection.session.reason ?? `${projection.witness}${live}${projection.moving ? ' · cadrage en mouvement' : ''}${idle}`;
  return `${first}\n${receiverLine(receiver) ?? `${sideBoards ? 'Aperçu : glisser gauche = orbite, droit = cible, molette = zoom · ' : ''}Cibles : ${targets}`}`;
}
