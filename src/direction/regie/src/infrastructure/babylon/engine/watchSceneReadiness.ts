import type { Scene } from '@babylonjs/core/scene';

/** Where the browser reports promise rejections nobody handled (the window in production). */
export type UnhandledRejectionSource = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

const defaultRejectionSource = (): UnhandledRejectionSource | undefined =>
  typeof window === 'undefined' ? undefined : window;

/**
 * A dynamic module that could not be downloaded. BabylonJS 8.56.2 loads its shaders this way and, when
 * the download fails, leaves the rejection unhandled instead of notifying onEffectErrorObservable.
 * Chrome and Firefox name the module; Safari does not, so any failed module import counts during startup.
 */
function failedModuleImport(reason: unknown): string | undefined {
  if (!(reason instanceof Error)) return undefined;
  return /dynamically imported module|module script failed/i.test(reason.message) ? reason.message : undefined;
}

/** Resolve only after a complete ready frame; reject GPU errors instead of announcing success. */
export function watchSceneReadiness(scene: Scene, rejections: UnhandledRejectionSource | undefined = defaultRejectionSource()) {
  const engine = scene.getEngine();
  let finish: (() => void) | undefined;
  let fail: ((reason: Error) => void) | undefined;
  const ready = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
  const cleanup = () => {
    scene.onAfterRenderObservable.remove(renderObserver);
    engine.onEffectErrorObservable.remove(errorObserver);
    scene.onDisposeObservable.remove(disposeObserver);
    rejections?.removeEventListener('unhandledrejection', onRejection);
  };
  const complete = (error?: Error) => {
    if (!finish) return;
    const resolve = finish;
    const reject = fail!;
    finish = undefined;
    cleanup();
    if (error) reject(error); else resolve();
  };
  const renderObserver = scene.onAfterRenderObservable.add(() => {
    if (scene.isReady(true)) complete();
  });
  const errorObserver = engine.onEffectErrorObservable.add(({ errors }) => {
    complete(new Error(`Préparation du shader impossible : ${errors}`));
  });
  const disposeObserver = scene.onDisposeObservable.add(() => complete(new Error('Préparation du rendu annulée.')));
  function onRejection(event: Event) {
    const failure = failedModuleImport((event as PromiseRejectionEvent).reason);
    if (failure) complete(new Error(`Préparation du shader impossible : ${failure}`));
  }
  rejections?.addEventListener('unhandledrejection', onRejection);
  return { ready, dispose: () => complete(new Error('Préparation du rendu annulée.')) };
}
