import { isProjectionPending, isPublic } from '../../domain/projection/projectionSession';
import type { ProjectionSession } from '../../domain/projection/projectionSession';
import { cameraSource, isProjectableCamera, sameSource, sourceLabel } from '../../domain/projection/projectionSource';
import type { ProjectionSource } from '../../domain/projection/projectionSource';

/**
 * Projection commands of the right-click menu on a camera case (additions of 14 December 2026). « Projeter Cn »
 * chooses the source and, without a projection in progress, starts it on the selected SORTIE; during the
 * projection it is a direct cut. It never routes, selects or edits anything of the concert. C1 is not offered.
 */
export type ProjectionMenuAction = 'project' | 'stop';
export interface ProjectionMenuItem {
  readonly action: ProjectionMenuAction | null;
  readonly label: string;
  readonly disabled: boolean;
  /** Source projected by a `project` item. */
  readonly target: ProjectionSource | null;
}

export function projectionActive(session: ProjectionSession): boolean {
  return isPublic(session) || isProjectionPending(session) || session.phase === 'interrupted';
}

/** « Projeter Cn » for a camera under the pointer, « Cn projetée » when it already is; nothing for C1. */
export function projectCameraItem(id: number, state: { readonly session: ProjectionSession; readonly source: ProjectionSource }): ProjectionMenuItem | null {
  if (!isProjectableCamera(id)) return null;
  const source = cameraSource(id);
  if (projectionActive(state.session) && sameSource(source, state.source)) return { action: null, label: `${sourceLabel(source)} projetée`, disabled: true, target: null };
  return { action: 'project', label: `Projeter ${sourceLabel(source)}`, disabled: false, target: source };
}

export function stopProjectionItem(session: ProjectionSession): ProjectionMenuItem | null {
  return projectionActive(session) ? { action: 'stop', label: 'Arrêter la projection', disabled: false, target: null } : null;
}
