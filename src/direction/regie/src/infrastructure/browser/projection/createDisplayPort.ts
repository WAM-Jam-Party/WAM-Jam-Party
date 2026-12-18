import type { DisplayPort, ExternalScreen } from '../../../application/ports/projection';
import type { DisplayCapabilities, PermissionState } from '../../../domain/projection/projectionCapabilities';

/**
 * Minimal typings of the Window Management API (absent from the TypeScript DOM library).
 * See https://developer.chrome.com/docs/capabilities/web-apis/window-management
 */
export interface ScreenDetailed {
  readonly label: string;
  readonly isPrimary: boolean;
  readonly isInternal?: boolean;
  readonly availLeft: number;
  readonly availTop: number;
  readonly availWidth: number;
  readonly availHeight: number;
}
export interface ScreenDetails extends EventTarget {
  readonly screens: readonly ScreenDetailed[];
  readonly currentScreen: ScreenDetailed;
}
type ManagedWindow = Window & { getScreenDetails?: () => Promise<ScreenDetails> };

export interface BrowserDisplayPort extends DisplayPort {
  /** Screen placement for an opened screen id, or null when unknown. */
  placement(id: string): ScreenDetailed | null;
  /** Called when the set of exposed screens changes (connection or removal); returns an unsubscribe. */
  onScreensChange(listener: () => void): () => void;
  /** Ids exposed right now (after detection), to detect a removed destination. */
  screenIds(): readonly string[];
}

const screenId = (screen: ScreenDetailed, index: number) => `screen-${index}-${screen.availLeft}-${screen.availTop}-${screen.availWidth}x${screen.availHeight}`;

/**
 * Reports only what the browser really exposes: a missing API is `unsupported`, a refused or blocked
 * permission is `denied`; neither proves that no screen is connected. Never scans nearby devices.
 */
export function createDisplayPort(host: ManagedWindow = window as ManagedWindow): BrowserDisplayPort {
  let details: ScreenDetails | null = null;
  const listeners = new Set<() => void>();
  const changed = () => { for (const listener of [...listeners]) listener(); };
  const supported = () => typeof host.getScreenDetails === 'function';
  const permission = async (): Promise<PermissionState> => {
    if (!supported()) return 'unsupported';
    try {
      const status = await host.navigator.permissions.query({ name: 'window-management' as PermissionName });
      return status.state;
    } catch {
      // Some browsers expose the method but not the permission name: asking is the only way to know.
      return 'prompt';
    }
  };
  const external = (all: readonly ScreenDetailed[]) => all.filter((screen) => screen !== details?.currentScreen);
  const load = async (): Promise<ScreenDetails> => {
    if (details) return details;
    const loaded = await host.getScreenDetails!();
    details = loaded;
    loaded.addEventListener('screenschange', changed);
    return loaded;
  };
  const capabilities = async (signal: AbortSignal): Promise<DisplayCapabilities> => {
    const state = await permission();
    if (signal.aborted) throw new Error('Détection annulée.');
    const fullscreen = typeof host.document?.documentElement?.requestFullscreen === 'function';
    if (state !== 'granted') return { windowManagement: state, externalScreens: null, fullscreen };
    try {
      const loaded = await load();
      return { windowManagement: 'granted', externalScreens: external(loaded.screens).length, fullscreen };
    } catch {
      return { windowManagement: 'denied', externalScreens: null, fullscreen };
    }
  };
  return {
    capabilities,
    async requestPermission(signal) {
      if (!supported()) return capabilities(signal);
      try { await load(); } catch (error) {
        if ((error as Error)?.name !== 'NotAllowedError') throw error;
      }
      return capabilities(signal);
    },
    async screens(signal): Promise<readonly ExternalScreen[]> {
      const state = await capabilities(signal);
      if (state.windowManagement !== 'granted' || !details) return [];
      return details.screens.map((screen, index) => ({ id: screenId(screen, index), label: screen.label || `Écran ${index + 1}`, primary: screen.isPrimary, screen }))
        .filter((entry) => entry.screen !== details!.currentScreen).map(({ id, label, primary }) => ({ id, label, primary }));
    },
    placement(id) {
      if (!details) return null;
      const index = details.screens.findIndex((screen, i) => screenId(screen, i) === id);
      return index === -1 ? null : details.screens[index];
    },
    screenIds: () => details ? details.screens.map(screenId) : [],
    onScreensChange(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
