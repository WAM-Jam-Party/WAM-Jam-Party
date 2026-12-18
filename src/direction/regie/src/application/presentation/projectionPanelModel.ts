import type { ProjectionSnapshot } from '../commands/projectionController';
import { isPublic } from '../../domain/projection/projectionSession';

/**
 * The dedicated preview always shows the framing sent to the public (section 5.5.2): while projecting,
 * even if APERÇU PROJECTION was not opened; otherwise once the preview holds a valid first image.
 */
export function showsGeneralImage(projection: ProjectionSnapshot): boolean {
  return (projection.session.preview && projection.previewReady) || isPublic(projection.session);
}

/** Two status lines of the dedicated preview board: what is framed, and what the public sees. */
export function projectionLabel(projection?: ProjectionSnapshot): string {
  if (!projection) return 'Projection indisponible\nLocal uniquement';
  const { session, witness, framing, notice } = projection;
  const second = notice ?? session.reason ?? witness;
  // A reduced projection profile is always shown: no silent quality reduction (T24).
  const profile = projection.profile && projection.profile.name !== 'standard' ? ` · réduit ${projection.profile.width}×${projection.profile.height}` : '';
  if (showsGeneralImage(projection) && projection.source.kind === 'camera') return `C${projection.source.id} projetée${profile}\n${second}`;
  if (showsGeneralImage(projection)) return `Vue générale · FOV ${Math.round(framing.fovDegrees)}°${profile}\n${second}`;
  if (session.preview) return `Préparation de la vue générale…\n${second}`;
  return `Aperçu général désactivé\n${second}`;
}
