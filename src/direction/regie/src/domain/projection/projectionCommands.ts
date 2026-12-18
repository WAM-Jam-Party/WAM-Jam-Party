import type { FramingDelta } from './projectionMotion';

/** Discrete framing commands shared by the spatial panel and the keyboard-accessible buttons. */
export const projectionCommands = [
  'orbit-left', 'orbit-right', 'general',
  'orbit-up', 'orbit-down', 'speed',
  'zoom-out', 'zoom-in', 'target-forward',
  'target-left', 'target-right', 'target-back',
] as const;
export type ProjectionCommand = typeof projectionCommands[number];

/** One press moves the goal by one step; the camera follows smoothly within its speed limits. */
export const projectionSteps = Object.freeze({ orbitDegrees: 15, elevationDegrees: 10, zoomDegrees: 5, targetMeters: 1 });

const deltas: Partial<Record<ProjectionCommand, FramingDelta>> = {
  'orbit-left': { azimuth: -projectionSteps.orbitDegrees },
  'orbit-right': { azimuth: projectionSteps.orbitDegrees },
  'orbit-up': { elevation: projectionSteps.elevationDegrees },
  'orbit-down': { elevation: -projectionSteps.elevationDegrees },
  // Optical zoom: ZOOM + narrows the vertical FOV, ZOOM − widens it.
  'zoom-in': { fov: -projectionSteps.zoomDegrees },
  'zoom-out': { fov: projectionSteps.zoomDegrees },
  'target-forward': { forward: projectionSteps.targetMeters },
  'target-back': { forward: -projectionSteps.targetMeters },
  'target-left': { right: -projectionSteps.targetMeters },
  'target-right': { right: projectionSteps.targetMeters },
};

/** Spatial key labels; a second line (detail) completes VUE, VITESSE and CIBLE ↑/↓ in the panel model. */
export const projectionCommandLabels: Readonly<Record<ProjectionCommand, string>> = Object.freeze({
  'orbit-left': 'ORBITE ←', 'orbit-right': 'ORBITE →', general: 'VUE',
  'orbit-up': 'PLUS HAUT ↑', 'orbit-down': 'PLUS BAS ↓', speed: 'VITESSE',
  'zoom-out': 'ZOOM −', 'zoom-in': 'ZOOM +', 'target-forward': 'CIBLE ↑',
  'target-left': 'CIBLE ←', 'target-right': 'CIBLE →', 'target-back': 'CIBLE ↓',
});

export interface ProjectionFramingActions {
  nudge(delta: FramingDelta): void;
  returnToGeneral(): { ok: boolean };
  setSlow(slow: boolean): void;
  snapshot(): { slow: boolean };
}

export function isProjectionCommand(value: string): value is ProjectionCommand {
  return (projectionCommands as readonly string[]).includes(value);
}

export function runProjectionCommand(actions: ProjectionFramingActions, command: ProjectionCommand): void {
  if (command === 'general') { actions.returnToGeneral(); return; }
  if (command === 'speed') { actions.setSlow(!actions.snapshot().slow); return; }
  const delta = deltas[command];
  if (!delta) throw new Error('Commande de cadrage inconnue.');
  actions.nudge(delta);
}
