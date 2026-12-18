import type { PeerFactory, PeerLink, PeerState } from '../../../application/ports/receiver';
import type { IceCandidate } from '../../../domain/projection/receiverProtocol';
import type { ProjectionProfile } from '../../../domain/rendering/projectionBudget';
import type { GeneralFrame, GeneralView } from '../../babylon/rendering/createGeneralView';

/**
 * Path RTT → video track, chosen at T23 (BabylonJS 9.34.0 has no API turning a RenderTargetTexture
 * into a MediaStream): the shared GPU→CPU copy of `GeneralView.readFrames` (T22) is put into a staging
 * canvas, drawn flipped into a dedicated capture canvas at the profile size, and that canvas only is
 * captured (`captureStream`) and encoded by WebRTC. The régie canvas is never captured.
 * Copies per sent frame: 1 GPU→CPU (shared), 1 CPU→staging canvas, 1 canvas draw, then the encoder.
 */
export interface CaptureStats { readonly links: number; readonly framesCaptured: number; readonly lastDrawMs: number; readonly maxDrawMs: number; readonly tracks: number; readonly encoders: number }
/** Encoder counters read from WebRTC statistics (`outbound-rtp`), for the T25 measures; null fields when not reported. */
export interface EncodingStats {
  readonly framesEncoded: number | null;
  readonly framesSent: number | null;
  readonly framesPerSecond: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly totalEncodeTimeMs: number | null;
  /** `none` when nothing limits quality; otherwise the reason given by the browser (cpu, bandwidth…). */
  readonly qualityLimitation: string | null;
}
export interface PeerSenderFactory extends PeerFactory {
  stats(): CaptureStats;
  /** Statistics of the open link, or null without link. */
  encoding(): Promise<EncodingStats | null>;
}
interface CaptureTrack extends MediaStreamTrack { requestFrame?: () => void }

export function createPeerSender(document: Document, view: Pick<GeneralView, 'readFrames'>, createConnection: (configuration: RTCConfiguration) => RTCPeerConnection = (configuration) => new RTCPeerConnection(configuration)): PeerSenderFactory {
  let links = 0, framesCaptured = 0, lastDrawMs = 0, maxDrawMs = 0;
  const open = new Set<RTCPeerConnection>();
  const now = () => (globalThis.performance ?? Date).now();
  return {
    stats: () => Object.freeze({ links, framesCaptured, lastDrawMs, maxDrawMs, tracks: links, encoders: links }),
    async encoding() {
      const connection = [...open].at(-1);
      if (!connection) return null;
      const report = await connection.getStats();
      let found: EncodingStats | null = null;
      report.forEach((entry: Record<string, unknown>) => {
        if (entry.type !== 'outbound-rtp' || entry.kind !== 'video') return;
        const number = (key: string) => typeof entry[key] === 'number' ? entry[key] as number : null;
        const encodeSeconds = number('totalEncodeTime');
        found = Object.freeze({
          framesEncoded: number('framesEncoded'), framesSent: number('framesSent'), framesPerSecond: number('framesPerSecond'),
          width: number('frameWidth'), height: number('frameHeight'), totalEncodeTimeMs: encodeSeconds === null ? null : encodeSeconds * 1000,
          qualityLimitation: typeof entry.qualityLimitationReason === 'string' ? entry.qualityLimitationReason : null,
        });
      });
      return found;
    },
    create(profile: ProjectionProfile): PeerLink {
      const canvas = document.createElement('canvas');
      canvas.width = profile.width; canvas.height = profile.height;
      const staging = document.createElement('canvas');
      const context = canvas.getContext('2d', { alpha: false }), stagingContext = staging.getContext('2d');
      if (!context || !stagingContext || typeof canvas.captureStream !== 'function') throw new Error('Capture vidéo du canvas indisponible dans ce navigateur.');
      // captureStream(0) + requestFrame: exactly one video frame per copied image when supported.
      const stream = canvas.captureStream(0);
      const track = stream.getVideoTracks()[0] as CaptureTrack | undefined;
      if (!track) throw new Error('Piste vidéo de projection indisponible.');
      const manual = typeof track.requestFrame === 'function';
      if (!manual) { track.stop(); }
      const sent = manual ? stream : canvas.captureStream(profile.framesPerSecond);
      const video = (manual ? track : sent.getVideoTracks()[0]) as CaptureTrack;
      // No silent quality reduction (section 5.5.5): WebRTC may lower the frame rate under load, never the resolution.
      video.contentHint = 'detail';
      let image: ImageData | null = null;
      const draw = (frame: GeneralFrame) => {
        const start = now();
        if (staging.width !== frame.width || staging.height !== frame.height || !image) {
          staging.width = frame.width; staging.height = frame.height;
          image = stagingContext.createImageData(frame.width, frame.height);
        }
        // The sent resolution is the general image's own (profile rebuilt at T24): never upscaled nor reduced here.
        if (canvas.width !== frame.width || canvas.height !== frame.height) { canvas.width = frame.width; canvas.height = frame.height; }
        image.data.set(frame.data);
        stagingContext.putImageData(image, 0, 0);
        // GPU rows are bottom-up: flip vertically while scaling to the profile size.
        context.setTransform(canvas.width / frame.width, 0, 0, -canvas.height / frame.height, 0, canvas.height);
        context.drawImage(staging, 0, 0);
        context.setTransform(1, 0, 0, 1, 0, 0);
        if (manual) video.requestFrame?.();
        framesCaptured++; lastDrawMs = now() - start; maxDrawMs = Math.max(maxDrawMs, lastDrawMs);
      };
      const stopFrames = view.readFrames(draw, profile.framesPerSecond);

      // No STUN/TURN server: host candidates of the local network only (section 5.5.4).
      const connection = createConnection({ iceServers: [] });
      links++; open.add(connection);
      connection.addTransceiver(video, { direction: 'sendonly', streams: [sent] });
      const candidates = new Set<(candidate: IceCandidate) => void>();
      const states = new Set<(state: PeerState) => void>();
      const pending: IceCandidate[] = [];
      let closed = false;
      const onCandidate = (event: RTCPeerConnectionIceEvent) => {
        if (!event.candidate || !event.candidate.candidate) return;
        const candidate: IceCandidate = { candidate: event.candidate.candidate, sdpMid: event.candidate.sdpMid, sdpMLineIndex: event.candidate.sdpMLineIndex };
        for (const listener of [...candidates]) listener(candidate);
      };
      const onState = () => { const state = connection.connectionState as PeerState; for (const listener of [...states]) listener(state); };
      connection.addEventListener('icecandidate', onCandidate);
      connection.addEventListener('connectionstatechange', onState);
      const flush = async () => { for (const candidate of pending.splice(0)) await connection.addIceCandidate(candidate).catch(() => undefined); };

      return {
        async offer(restart) {
          if (closed) throw new Error('Connexion de projection fermée.');
          const offer = await connection.createOffer(restart ? { iceRestart: true } : undefined);
          await connection.setLocalDescription(offer);
          return connection.localDescription?.sdp ?? offer.sdp ?? '';
        },
        async accept(answer) {
          if (closed) return;
          await connection.setRemoteDescription({ type: 'answer', sdp: answer });
          // Bounded encoder rate (the profile cadence) and the profile resolution kept by the encoder.
          const sender = connection.getSenders().find((entry) => entry.track === video);
          const parameters = sender?.getParameters() as (RTCRtpSendParameters & { degradationPreference?: string }) | undefined;
          if (sender && parameters?.encodings?.length) {
            parameters.encodings.forEach((encoding) => { encoding.maxFramerate = profile.framesPerSecond; encoding.scaleResolutionDownBy = 1; });
            parameters.degradationPreference = 'maintain-resolution';
            await sender.setParameters(parameters).catch(() => undefined);
          }
          await flush();
        },
        async addCandidate(candidate) {
          if (closed) return;
          // Candidates may overtake the answer on the relay: keep them until it is applied.
          if (!connection.remoteDescription) { pending.push(candidate); return; }
          await connection.addIceCandidate(candidate);
        },
        onCandidate(listener) { candidates.add(listener); return () => { candidates.delete(listener); }; },
        onState(listener) { states.add(listener); return () => { states.delete(listener); }; },
        close() {
          if (closed) return;
          closed = true; links--; open.delete(connection);
          stopFrames();
          connection.removeEventListener('icecandidate', onCandidate);
          connection.removeEventListener('connectionstatechange', onState);
          candidates.clear(); states.clear(); pending.length = 0;
          for (const entry of sent.getTracks()) entry.stop();
          connection.close();
          canvas.width = 0; canvas.height = 0; staging.width = 0; staging.height = 0; image = null;
        },
      };
    },
  };
}
