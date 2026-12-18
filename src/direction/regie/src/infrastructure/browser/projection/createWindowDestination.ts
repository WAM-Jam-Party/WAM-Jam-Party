import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { DestinationEvent, DestinationHandle, DestinationPort } from '../../../application/ports/projection';
import { fitProjection } from '../../../domain/rendering/projectionBudget';
import type { GeneralFrame, GeneralView } from '../../babylon/rendering/createGeneralView';
import type { BrowserDisplayPort } from './createDisplayPort';

export const windowMessages = Object.freeze({
  blocked: 'Fenêtre de projection bloquée par le navigateur : autoriser les fenêtres pour ce site, puis réessayer.',
  closed: 'Fenêtre de projection fermée.',
  removed: 'Écran externe retiré : la sortie n’est plus affichée sur l’écran choisi.',
  unknownScreen: 'Écran choisi introuvable : relancer la détection.',
  waiting: 'En attente de l’image de projection…',
  interrupted: 'Projection interrompue',
});

/**
 * Clean public window: a canvas showing only the general image (letterboxed, never stretched), plus a
 * « Afficher en plein écran » button that hides itself in fullscreen. Commands stay in the régie window.
 */
export function createWindowDestination(kind: 'external-screen' | 'local-window', host: Window, view: Pick<GeneralView, 'readFrames'>, display?: BrowserDisplayPort): DestinationPort<BaseTexture> {
  return {
    kind,
    open(request, signal): Promise<DestinationHandle> {
      if (signal.aborted) return Promise.reject(new Error('Projection annulée.'));
      let features = 'popup=yes,width=960,height=540';
      if (kind === 'external-screen') {
        const screen = request.screen ? display?.placement(request.screen) : null;
        if (!screen) return Promise.reject(new Error(windowMessages.unknownScreen));
        features = `popup=yes,left=${screen.availLeft},top=${screen.availTop},width=${screen.availWidth},height=${screen.availHeight}`;
      }
      // Synchronous on purpose: this runs within the user's PROJETER activation.
      const output = host.open('', `projection-${Date.now()}`, features);
      if (!output) return Promise.reject(new Error(windowMessages.blocked));
      try {
        return Promise.resolve(present(output, kind, request.screen ?? null, request.profile.framesPerSecond, view, display, signal));
      } catch (error) {
        output.close();
        return Promise.reject(error instanceof Error ? error : new Error('Fenêtre de projection indisponible.'));
      }
    },
  };
}

function present(output: Window, kind: DestinationHandle['kind'], screen: string | null, fps: number, view: Pick<GeneralView, 'readFrames'>, display: BrowserDisplayPort | undefined, signal: AbortSignal): DestinationHandle {
  const document = output.document;
  document.title = 'Projection — image publique';
  document.documentElement.lang = 'fr';
  const style = document.createElement('style');
  style.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden;font-family:system-ui,sans-serif}canvas{display:block;width:100vw;height:100vh}[hidden]{display:none!important}'
    + '#wait{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#c9e4ec;font-size:1.4rem}'
    + 'button{position:fixed;right:16px;bottom:16px;padding:10px 14px;font:inherit;border-radius:6px;border:1px solid #527183;background:#1c3442;color:#e4edf5;cursor:pointer}'
    + 'button:focus-visible{outline:3px solid #ffd16a;outline-offset:2px}';
  document.head.append(style);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Image de projection');
  const wait = document.createElement('div'); wait.id = 'wait'; wait.textContent = windowMessages.waiting;
  const full = document.createElement('button'); full.type = 'button'; full.textContent = 'Afficher en plein écran';
  document.body.append(canvas, wait, full);
  const context = canvas.getContext('2d');
  // Staging canvas at the profile size; the visible canvas flips rows and letterboxes.
  const staging = document.createElement('canvas');
  const stagingContext = staging.getContext('2d');
  if (!context || !stagingContext) throw new Error('Canvas 2D indisponible dans la fenêtre de projection.');

  const listeners = new Set<(event: DestinationEvent) => void>();
  const emit = (event: DestinationEvent) => { for (const listener of [...listeners]) listener(event); };
  let closed = false, presented = false, interrupted = false, paused = false;
  let resolveFirst!: () => void;
  const first = new Promise<void>((resolve) => { resolveFirst = resolve; });
  let image: ImageData | null = null;

  const draw = (frame: GeneralFrame) => {
    if (closed) return;
    if (output.closed) { shutdown(windowMessages.closed); return; }
    if (interrupted || paused) return;
    if (staging.width !== frame.width || staging.height !== frame.height || !image) {
      staging.width = frame.width; staging.height = frame.height;
      image = stagingContext.createImageData(frame.width, frame.height);
    }
    image.data.set(frame.data);
    stagingContext.putImageData(image, 0, 0);
    const ratio = output.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(output.innerWidth * ratio)), height = Math.max(1, Math.round(output.innerHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const box = fitProjection(width, height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#000'; context.fillRect(0, 0, width, height);
    // GPU rows are bottom-up: flip vertically while scaling into the letterbox.
    context.setTransform(box.width / frame.width, 0, 0, -box.height / frame.height, box.x, box.y + box.height);
    context.drawImage(staging, 0, 0);
    if (!presented) { presented = true; wait.hidden = true; resolveFirst(); }
    else if (!wait.hidden) wait.hidden = true;
  };
  const stopFrames = view.readFrames(draw, fps);

  const enterFullscreen = () => { void document.documentElement.requestFullscreen?.().catch(() => undefined); };
  const fullscreenChange = () => {
    full.hidden = !!document.fullscreenElement;
    if (!document.fullscreenElement && presented) emit({ type: 'fullscreen-exited' });
  };
  const pageHide = () => shutdown(windowMessages.closed);
  full.addEventListener('click', enterFullscreen);
  document.addEventListener('fullscreenchange', fullscreenChange);
  output.addEventListener('pagehide', pageHide);
  const screensChanged = () => {
    if (kind !== 'external-screen' || !screen || !display) return;
    const present = display.screenIds().includes(screen);
    if (!present && !interrupted) { interrupted = true; wait.hidden = false; wait.textContent = windowMessages.interrupted; emit({ type: 'interrupted', reason: windowMessages.removed }); }
    else if (present && interrupted) { interrupted = false; wait.hidden = true; emit({ type: 'resumed' }); }
  };
  const stopScreens = display?.onScreensChange(screensChanged) ?? (() => undefined);
  const aborted = () => close();
  signal.addEventListener('abort', aborted, { once: true });

  function release() {
    if (closed) return false;
    closed = true;
    stopFrames(); stopScreens();
    signal.removeEventListener('abort', aborted);
    full.removeEventListener('click', enterFullscreen);
    document.removeEventListener('fullscreenchange', fullscreenChange);
    output.removeEventListener('pagehide', pageHide);
    return true;
  }
  function shutdown(reason: string) { if (release()) emit({ type: 'closed', reason }); }
  function close() { if (release() && !output.closed) output.close(); }

  return {
    kind,
    firstFrame: (abort) => abort.aborted ? Promise.reject(new Error('Projection annulée.')) : new Promise<void>((resolve, reject) => {
      const cancel = () => reject(new Error('Projection annulée.'));
      abort.addEventListener('abort', cancel, { once: true });
      void first.then(() => { abort.removeEventListener('abort', cancel); resolve(); });
    }),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    close,
    // Paused general image (T24): the public sees « Projection interrompue », never a frozen image claimed live.
    pause() { if (closed || paused) return; paused = true; wait.hidden = false; wait.textContent = windowMessages.interrupted; },
    resume() { if (closed || !paused) return; paused = false; if (!interrupted && !presented) wait.textContent = windowMessages.waiting; },
  };
}
