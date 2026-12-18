import type { ProjectionSession } from '../../domain/projection/projectionSession';
import type { ProjectionSource } from '../../domain/projection/projectionSource';
import { projectCameraItem, projectionActive } from './projectionMenuModel';
import type { ProjectionMenuItem } from './projectionMenuModel';

/**
 * Camera preview window (addition of 16 December 2026): what the selected camera films, on air or not, to check
 * a shot before broadcasting or projecting it. Short texts; the reasons go to the buttons' tooltips.
 */
export interface CameraPreviewState {
  readonly cameraId: number;
  readonly cameraIds: readonly number[];
  readonly routes: Readonly<Record<number, number | null>>;
  readonly projection: { readonly session: ProjectionSession; readonly source: ProjectionSource } | null;
  readonly broadcast: { readonly enabled: boolean; readonly reason: string };
  readonly locked: boolean;
  readonly error: string | null;
}
export interface PreviewAction { readonly label: string; readonly disabled: boolean; readonly reason: string }
export interface CameraPreviewModel {
  readonly title: string;
  readonly options: readonly { readonly id: number; readonly label: string }[];
  /** « Hors antenne », or where the image is seen: screens and projection. */
  readonly status: string;
  readonly live: boolean;
  readonly broadcast: PreviewAction;
  readonly project: PreviewAction & { readonly item: ProjectionMenuItem | null };
  readonly message: string;
  readonly error: boolean;
}

export const previewNavigationHint = 'Glisser : orbite · Maj : panoramique · Ctrl : travelling · Molette : avancer/reculer · Échap : annuler';

export function cameraPreviewModel(state: CameraPreviewState): CameraPreviewModel {
  const id = state.cameraId;
  const screens = Object.entries(state.routes).filter(([, source]) => source === id).map(([screen]) => Number(screen)).sort((a, b) => a - b);
  const projected = !!state.projection && projectionActive(state.projection.session) && state.projection.source.kind === 'camera' && state.projection.source.id === id;
  const seen = [screens.length ? `${screens.length > 1 ? 'écrans' : 'écran'} ${screens.join(', ')}` : '', projected ? 'projetée' : ''].filter(Boolean);
  const item = state.projection ? projectCameraItem(id, state.projection) : null;
  const projectReason = !state.projection ? 'Projection indisponible.' : !item ? 'C1 n’est pas proposée pour la projection.' : item.disabled ? `C${id} est déjà projetée.` : '';
  return {
    title: `Aperçu C${id}`,
    options: state.cameraIds.map((camera) => ({ id: camera, label: `C${camera}` })),
    status: seen.length ? `À l’antenne · ${seen.join(' · ')}` : 'Hors antenne',
    live: seen.length > 0,
    broadcast: { label: 'Diffuser', disabled: !state.broadcast.enabled, reason: state.broadcast.reason },
    project: { label: item?.disabled ? 'Projetée' : 'Projeter', disabled: !!projectReason, reason: projectReason, item: item && !item.disabled ? item : null },
    message: state.error ?? (state.locked ? `C${id} participe à un passage : navigation suspendue.` : ''),
    error: !!state.error,
  };
}
