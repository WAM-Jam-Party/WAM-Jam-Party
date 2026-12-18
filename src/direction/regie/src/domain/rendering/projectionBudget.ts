import { sourceBudget, sourceLimits } from './sourceBudget';
import type { SourceConsumer } from './sourceBudget';

/** The general projection image adds at most one clean scene pass, shared by preview and destination. */
export type ProjectionUse = 'general-preview' | 'destination';
export interface ProjectionConsumer { readonly owner: string; readonly use: ProjectionUse }
export const projectionSourceLimits = Object.freeze({ live: 4, preview: 5, transition: 5, travel: 6 });

/** Separate counters, never merged into the capture budget. */
export interface ProjectionCounters {
  readonly scenePasses: number;
  readonly copies: number;
  readonly presentationDraws: number;
  readonly captures: number;
  readonly encoders: number;
  readonly tracks: number;
}

export function combinedSourceBudget(captures: readonly SourceConsumer[], context: keyof typeof sourceLimits, projection: readonly ProjectionConsumer[]) {
  const capture = sourceBudget(captures, context);
  const owners = new Set<string>();
  for (const consumer of projection) {
    if (!consumer.owner || owners.has(consumer.owner) || captures.some((entry) => entry.owner === consumer.owner)) throw new Error('Consommateur de projection invalide ou dupliqué.');
    if (consumer.use !== 'general-preview' && consumer.use !== 'destination') throw new Error('Usage de projection invalide.');
    owners.add(consumer.owner);
  }
  if (projection.filter((entry) => entry.use === 'destination').length > 1) throw new Error('Une seule destination de projection à la fois.');
  const projectionPasses = projection.length > 0 ? 1 : 0;
  const limit = projectionPasses ? projectionSourceLimits[context] : sourceLimits[context];
  const total = capture.active + projectionPasses;
  if (total > limit) throw new Error('Budget de rendu avec projection dépassé.');
  return Object.freeze({ ...capture, projectionPasses, total, limit });
}

export function validateProjectionCounters(counters: ProjectionCounters): void {
  if (!Object.values(counters).every((value) => Number.isInteger(value) && value >= 0)) throw new Error('Compteurs de projection invalides.');
  if (counters.scenePasses > 1) throw new Error('Une seule passe générale est autorisée.');
  if (counters.encoders > 1 || counters.tracks > 1) throw new Error('Un seul flux vidéo de projection est autorisé.');
  if (counters.encoders > counters.tracks) throw new Error('Encodage sans piste vidéo.');
}

export type ProjectionProfileName = 'standard' | 'reduced';
export interface ProjectionProfile { readonly name: ProjectionProfileName; readonly width: number; readonly height: number; readonly framesPerSecond: number }
export const projectionProfiles: Readonly<Record<ProjectionProfileName, ProjectionProfile>> = Object.freeze({
  standard: Object.freeze({ name: 'standard', width: 1280, height: 720, framesPerSecond: 30 }),
  reduced: Object.freeze({ name: 'reduced', width: 640, height: 360, framesPerSecond: 30 }),
});

export function projectionProfile(name: string): ProjectionProfile {
  if (name !== 'standard' && name !== 'reduced') throw new RangeError('Profil de projection inconnu.');
  return projectionProfiles[name];
}

/** Letterbox rectangle preserving the full 16:9 framing in any destination format, without stretching. */
export function fitProjection(width: number, height: number) {
  if (![width, height].every((value) => Number.isFinite(value) && value > 0)) throw new Error('Taille de destination invalide.');
  const scale = Math.min(width / 16, height / 9);
  const w = 16 * scale, h = 9 * scale;
  return Object.freeze({ x: (width - w) / 2, y: (height - h) / 2, width: w, height: h });
}

/**
 * Render graph: captures feed the concert screens, the general pass films the concert and those screens,
 * and its image only feeds the dedicated preview and the destination. Throws on any cycle or reverse use.
 */
export type RenderNodeKind = 'capture' | 'screen' | 'projection' | 'general-preview' | 'destination';
export interface RenderNode { readonly id: string; readonly kind: RenderNodeKind; readonly reads: readonly string[] }
const allowedInputs: Readonly<Record<RenderNodeKind, readonly RenderNodeKind[]>> = Object.freeze({
  capture: [], screen: ['capture'], projection: ['screen'], 'general-preview': ['projection'], destination: ['projection'],
});

export function validateRenderGraph(nodes: readonly RenderNode[]): readonly string[] {
  const byId = new Map<string, RenderNode>();
  for (const node of nodes) {
    if (!node.id || byId.has(node.id) || !(node.kind in allowedInputs)) throw new Error('Nœud de rendu invalide ou dupliqué.');
    byId.set(node.id, node);
  }
  if (nodes.filter((node) => node.kind === 'projection').length > 1) throw new Error('Une seule passe générale est autorisée.');
  for (const node of nodes) for (const input of node.reads) {
    const source = byId.get(input);
    if (!source) throw new Error(`Entrée de rendu inconnue : ${input}.`);
    if (!allowedInputs[node.kind].includes(source.kind)) throw new Error(`Routage interdit : ${source.kind} vers ${node.kind}.`);
  }
  // Allowed kinds already form a strict order, so a valid graph is acyclic; return its draw order.
  const order: RenderNodeKind[] = ['capture', 'screen', 'projection', 'general-preview', 'destination'];
  return Object.freeze([...nodes].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map((node) => node.id));
}
