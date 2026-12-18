import { projectionActive } from '../../../application/presentation/projectionMenuModel';
import { recordButtonLabel, recorderVisible } from '../../../domain/projection/projectionRecording';
import type { ProjectionSession } from '../../../domain/projection/projectionSession';
import { attachDraggablePanel } from '../attachDraggablePanel';
import type { ProjectionRecorder } from './createProjectionRecorder';

export interface RecordedProjection {
  snapshot(): { readonly session: ProjectionSession };
  subscribe(listener: () => void): () => void;
}

/**
 * Movable « ● Enregistrer » widget shown with the projection (addition of 15 December 2026): one click records
 * what the public sees, a second click stops and saves the video on the computer; « Rejouer » shows it again in a
 * player, which can also open any saved file. The take stops and is saved when the projection ends.
 */
export function attachProjectionRecorder(doc: Document, recorder: ProjectionRecorder, projection: RecordedProjection, storage: () => Storage): () => void {
  const widget = doc.getElementById('projection-recorder');
  const toggle = widget?.querySelector<HTMLButtonElement>('[data-recorder="toggle"]'), replay = widget?.querySelector<HTMLButtonElement>('[data-recorder="replay"]');
  const status = widget?.querySelector<HTMLElement>('[data-recorder="status"]');
  const player = doc.getElementById('recording-player') as HTMLDialogElement | null;
  const video = player?.querySelector<HTMLVideoElement>('video'), file = player?.querySelector<HTMLInputElement>('[data-player="file"]');
  const close = player?.querySelector<HTMLButtonElement>('[data-player="close"]'), title = player?.querySelector<HTMLElement>('[data-player="name"]');
  if (!widget || !toggle || !replay || !status) return () => undefined;
  let opened: string | null = null;
  const forget = () => { if (opened) { URL.revokeObjectURL(opened); opened = null; } };
  const show = (url: string, name: string) => {
    if (!player || !video) return;
    video.src = url;
    if (title) title.textContent = name;
    if (!player.open) player.show();
    void video.play().catch(() => undefined);
  };
  const onToggle = () => { if (recorder.snapshot().phase === 'idle') recorder.start(); else recorder.stop(); };
  const onReplay = () => { const take = recorder.snapshot().last; if (take) { forget(); show(take.url, take.name); } };
  const onFile = () => {
    const chosen = file?.files?.[0];
    if (!chosen) return;
    forget(); opened = URL.createObjectURL(chosen); show(opened, chosen.name);
    file!.value = '';
  };
  const onClose = () => { video?.pause(); video?.removeAttribute('src'); video?.load(); forget(); player?.close(); };
  let projecting = false;
  const refresh = () => {
    const state = recorder.snapshot();
    const active = projectionActive(projection.snapshot().session);
    // The projection ended during a take: the video is saved.
    if (projecting && !active && state.phase === 'recording') recorder.stop();
    projecting = active;
    const now = recorder.snapshot();
    widget.hidden = !recorderVisible({ projecting: active, phase: now.phase, hasRecording: !!now.last });
    toggle.hidden = !active && now.phase === 'idle';
    toggle.textContent = recordButtonLabel(now.phase, now.elapsedMs);
    toggle.disabled = now.phase === 'saving';
    toggle.setAttribute('aria-pressed', String(now.phase === 'recording'));
    toggle.title = now.phase === 'recording' ? 'Arrêter et sauvegarder la vidéo' : 'Enregistrer ce que voient les spectateurs';
    widget.dataset.recording = String(now.phase === 'recording');
    replay.hidden = !now.last;
    status.textContent = now.message ?? '';
    status.dataset.state = now.error ? 'error' : 'ready';
    status.title = now.last && !now.error ? now.last.name : '';
  };
  toggle.addEventListener('click', onToggle); replay.addEventListener('click', onReplay);
  file?.addEventListener('change', onFile); close?.addEventListener('click', onClose);
  const detachDrag = attachDraggablePanel(widget, storage, 'virtual-concert-projection-recorder');
  const unsubscribe = recorder.subscribe(refresh), unsubscribeProjection = projection.subscribe(refresh);
  refresh();
  return () => {
    unsubscribe(); unsubscribeProjection(); detachDrag();
    toggle.removeEventListener('click', onToggle); replay.removeEventListener('click', onReplay);
    file?.removeEventListener('change', onFile); close?.removeEventListener('click', onClose);
    onClose(); widget.hidden = true;
  };
}
