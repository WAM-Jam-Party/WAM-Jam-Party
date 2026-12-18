/**
 * Recording of the projected image (addition of 15 December 2026, on the user's request): while projecting, the
 * director saves on the computer a video of exactly what the public sees, then replays it.
 */
export type RecordingPhase = 'idle' | 'recording' | 'saving';

/** Long enough for a lesson take, short enough for the browser memory (the video is kept until saved). */
export const maxRecordingMs = 30 * 60 * 1000;

export interface RecordingType { readonly mimeType: string; readonly extension: 'webm' | 'mp4' }
/** Preferred formats, best first; the browser tells which ones it can encode. */
export const recordingTypes: readonly RecordingType[] = Object.freeze([
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
  { mimeType: 'video/mp4', extension: 'mp4' },
] as const);

export function chooseRecordingType(isSupported: (mimeType: string) => boolean): RecordingType | null {
  return recordingTypes.find((type) => { try { return isSupported(type.mimeType); } catch { return false; } }) ?? null;
}

const two = (value: number) => String(value).padStart(2, '0');

/** « projection-2026-12-15_14-05-09.webm », local time: sorts by date, no character refused by file systems. */
export function recordingFileName(date: Date, extension: RecordingType['extension']): string {
  if (Number.isNaN(date.getTime())) throw new Error('Date d’enregistrement invalide.');
  return `projection-${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}_${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}.${extension}`;
}

/** « 0:07 », « 12:30 », « 1:02:03 ». */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60, rest = seconds % 60;
  return hours ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

/** Short label of the record button. */
export function recordButtonLabel(phase: RecordingPhase, elapsedMs: number): string {
  if (phase === 'recording') return `■ ${formatElapsed(elapsedMs)}`;
  if (phase === 'saving') return 'Sauvegarde…';
  return '● Enregistrer';
}

/** The widget appears with the projection, stays while a take is saved, and keeps « Rejouer » afterwards. */
export function recorderVisible(state: { readonly projecting: boolean; readonly phase: RecordingPhase; readonly hasRecording: boolean }): boolean {
  return state.projecting || state.phase !== 'idle' || state.hasRecording;
}
