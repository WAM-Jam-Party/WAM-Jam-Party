import type { DirectorMessage, IceCandidate, ReceiverMessage } from '../../domain/projection/receiverProtocol';
import type { ProjectionProfile } from '../../domain/rendering/projectionBudget';

/**
 * Ports of the receiver mode (T23). No DOM, WebRTC or network type here: the browser adapters live in
 * `infrastructure/network/projection/`. The local service only relays; the policy stays in the domain.
 */
export interface SignalingSession {
  /** Receiver page addresses announced by the local service, one per network interface. */
  readonly addresses: readonly string[];
  send(to: string, message: DirectorMessage): Promise<void>;
  subscribe(listener: (from: string, message: ReceiverMessage) => void): () => void;
  /** The service stream ended (service stopped, unreachable, or session replaced). */
  onLost(listener: (reason: string) => void): () => void;
  /** Idempotent; closes the session on the service, which informs every receiver. */
  close(): void;
}
export interface SignalingPort {
  /** Explicitly started local service reachable from the régie. */
  open(signal: AbortSignal): Promise<SignalingSession>;
}

export type PeerState = 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed';

/** One sending peer connection carrying the clean general image only, with its own capture and track. */
export interface PeerLink {
  /** Creates a local offer; `restart` asks for an ICE restart after a network interruption. */
  offer(restart: boolean): Promise<string>;
  accept(answer: string): Promise<void>;
  addCandidate(candidate: IceCandidate): Promise<void>;
  onCandidate(listener: (candidate: IceCandidate) => void): () => void;
  onState(listener: (state: PeerState) => void): () => void;
  /** Idempotent: stops the track, the capture and the connection. */
  close(): void;
}
export interface PeerFactory {
  create(profile: ProjectionProfile): PeerLink;
}
