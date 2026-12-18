import { chooseRecordingType, maxRecordingMs, recordingFileName } from '../../../domain/projection/projectionRecording';
import type { RecordingPhase } from '../../../domain/projection/projectionRecording';
import type { GeneralFrame, GeneralView } from '../../babylon/rendering/createGeneralView';

export interface ProjectionRecording { readonly name: string; readonly url: string; readonly bytes: number; readonly durationMs: number }
export interface ProjectionRecorderSnapshot {
  readonly phase: RecordingPhase;
  readonly elapsedMs: number;
  /** Last saved take, replayable in the page until the next one. */
  readonly last: ProjectionRecording | null;
  readonly message: string | null;
  readonly error: boolean;
}
export interface ProjectionRecorder {
  snapshot(): ProjectionRecorderSnapshot;
  subscribe(listener: () => void): () => void;
  start(): void;
  stop(): void;
  dispose(): void;
}

interface CaptureTrack extends MediaStreamTrack { requestFrame?: () => void }
interface Recorder { start(timeslice?: number): void; stop(): void; readonly state: string; ondataavailable: ((event: { data: Blob }) => void) | null; onstop: (() => void) | null; onerror: (() => void) | null }

export interface ProjectionRecorderOptions {
  readonly document: Document;
  /** The general image the public window draws: same GPU copy, same flip, nothing of the régie. */
  readonly view: Pick<GeneralView, 'readFrames'>;
  framesPerSecond(): number;
  now?(): number;
  isTypeSupported?(mimeType: string): boolean;
  createRecorder?(stream: MediaStream, mimeType: string): Recorder;
  /** Saves the file on the computer (browser download by default). */
  save?(blob: Blob, name: string): void;
  createUrl?(blob: Blob): string;
  revokeUrl?(url: string): void;
}

export const recorderMessages = Object.freeze({
  unsupported: 'Enregistrement vidéo indisponible dans ce navigateur.',
  empty: 'Aucune image enregistrée.',
  failed: 'Enregistrement interrompu par le navigateur.',
  saved: 'Vidéo sauvegardée.',
});

/**
 * Records the projected image (addition of 15 December 2026): the frames of `GeneralView.readFrames` are drawn,
 * flipped, into a canvas of the profile size, captured with `captureStream` and encoded by `MediaRecorder`.
 * Stopping saves the video on the computer and keeps it for an in-page replay.
 */
export function createProjectionRecorder(options: ProjectionRecorderOptions): ProjectionRecorder {
  const host = options.document.defaultView;
  const now = options.now ?? (() => (globalThis.performance ?? Date).now());
  const isTypeSupported = options.isTypeSupported ?? ((type: string) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type));
  const createRecorder = options.createRecorder ?? ((stream: MediaStream, mimeType: string) => new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 }) as unknown as Recorder);
  const createUrl = options.createUrl ?? ((blob: Blob) => URL.createObjectURL(blob));
  const revokeUrl = options.revokeUrl ?? ((url: string) => URL.revokeObjectURL(url));
  const save = options.save ?? ((blob: Blob, name: string) => {
    const link = options.document.createElement('a');
    const url = createUrl(blob);
    link.href = url; link.download = name; link.hidden = true;
    options.document.body.append(link); link.click(); link.remove();
    host?.setTimeout(() => revokeUrl(url), 60_000);
  });
  const listeners = new Set<() => void>();
  let phase: RecordingPhase = 'idle', elapsedMs = 0, last: ProjectionRecording | null = null, message: string | null = null, error = false;
  let session: { recorder: Recorder; stopFrames: () => void; tracks: MediaStreamTrack[]; ticker: number | undefined; startedAt: number; name: string; mimeType: string; chunks: Blob[] } | null = null;
  const emit = () => { for (const listener of [...listeners]) listener(); };

  const release = () => {
    if (!session) return;
    session.stopFrames();
    if (session.ticker !== undefined) host?.clearInterval(session.ticker);
    session.tracks.forEach((track) => track.stop());
  };
  const finish = () => {
    const current = session;
    if (!current) return;
    release(); session = null; phase = 'idle';
    const blob = new Blob(current.chunks, { type: current.mimeType.split(';')[0] });
    if (!blob.size) { message = recorderMessages.empty; error = true; emit(); return; }
    if (last) revokeUrl(last.url);
    last = Object.freeze({ name: current.name, url: createUrl(blob), bytes: blob.size, durationMs: elapsedMs });
    try { save(blob, current.name); message = recorderMessages.saved; error = false; }
    catch { message = 'Sauvegarde impossible : rejouer puis réessayer.'; error = true; }
    emit();
  };
  const fail = (reason: string) => {
    release(); session = null; phase = 'idle'; message = reason; error = true; emit();
  };

  function stopRecording(): void {
    if (phase !== 'recording' || !session) return;
    elapsedMs = now() - session.startedAt;
    phase = 'saving';
    session.stopFrames(); session.stopFrames = () => undefined;
    emit();
    if (session.recorder.state === 'inactive') finish(); else session.recorder.stop();
  }

  return {
    snapshot: () => Object.freeze({ phase, elapsedMs, last, message, error }),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() {
      if (phase !== 'idle') return;
      const type = chooseRecordingType(isTypeSupported);
      const canvas = options.document.createElement('canvas'), staging = options.document.createElement('canvas');
      const context = canvas.getContext('2d', { alpha: false }), stagingContext = staging.getContext('2d');
      if (!type || !context || !stagingContext || typeof canvas.captureStream !== 'function') { message = recorderMessages.unsupported; error = true; emit(); return; }
      const fps = options.framesPerSecond();
      // captureStream(0) + requestFrame: exactly one video frame per projected image when supported.
      let stream = canvas.captureStream(0);
      let track = stream.getVideoTracks()[0] as CaptureTrack | undefined;
      if (!track || typeof track.requestFrame !== 'function') { track?.stop(); stream = canvas.captureStream(fps); track = stream.getVideoTracks()[0] as CaptureTrack | undefined; }
      if (!track) { message = recorderMessages.unsupported; error = true; emit(); return; }
      let recorder: Recorder;
      try { recorder = createRecorder(stream, type.mimeType); } catch { track.stop(); message = recorderMessages.unsupported; error = true; emit(); return; }
      let image: ImageData | null = null;
      const draw = (frame: GeneralFrame) => {
        if (staging.width !== frame.width || staging.height !== frame.height || !image) {
          staging.width = canvas.width = frame.width; staging.height = canvas.height = frame.height;
          image = stagingContext.createImageData(frame.width, frame.height);
        }
        image.data.set(frame.data);
        stagingContext.putImageData(image, 0, 0);
        // GPU rows are bottom-up: flip vertically, like the public window.
        context.setTransform(1, 0, 0, -1, 0, frame.height);
        context.drawImage(staging, 0, 0);
        track?.requestFrame?.();
      };
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = finish;
      recorder.onerror = () => fail(recorderMessages.failed);
      const startedAt = now();
      session = { recorder, stopFrames: () => undefined, tracks: stream.getTracks(), ticker: undefined, startedAt, name: recordingFileName(new Date(), type.extension), mimeType: type.mimeType, chunks };
      phase = 'recording'; elapsedMs = 0; message = null; error = false;
      session.stopFrames = options.view.readFrames(draw, fps);
      recorder.start(1000);
      session.ticker = host?.setInterval(() => {
        if (!session || phase !== 'recording') return;
        elapsedMs = now() - session.startedAt;
        if (elapsedMs >= maxRecordingMs) stopRecording(); else emit();
      }, 250);
      emit();
    },
    stop: stopRecording,
    dispose() {
      if (session) { const current = session; current.recorder.onstop = null; current.recorder.ondataavailable = null; if (current.recorder.state !== 'inactive') current.recorder.stop(); release(); session = null; }
      if (last) revokeUrl(last.url);
      last = null; phase = 'idle'; listeners.clear();
    },
  };
}
