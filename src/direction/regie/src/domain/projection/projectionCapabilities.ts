/**
 * Capabilities as reported by browser adapters, never inferred by the domain. An absent permission
 * does not prove an absent screen; Bluetooth is never offered as a video transport.
 */
export type PermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';
export interface DisplayCapabilities {
  /** Window Management permission/feature as reported by the adapter. */
  readonly windowManagement: PermissionState;
  /** Number of extra screens exposed by the system, or null when the adapter cannot know. */
  readonly externalScreens: number | null;
  readonly fullscreen: boolean;
}
export interface ReceiverCapabilities {
  readonly webRtc: boolean;
  readonly canvasCapture: boolean;
  /** Local signalling service started explicitly by the user for receiver mode. */
  readonly signaling: 'stopped' | 'running' | 'unreachable';
  readonly secureOrigin: boolean;
}

export type ProjectionAction = 'choose-screen' | 'request-permission' | 'retry' | 'connect-device' | 'open-local-window' | 'move-window-manually';
export interface DisplayAvailability {
  readonly status: 'screens-available' | 'permission-needed' | 'no-external-screen' | 'detection-unavailable' | 'error';
  readonly message: string;
  readonly actions: readonly ProjectionAction[];
}
export interface ReceiverAvailability {
  readonly available: boolean;
  readonly message: string;
}

export function validateDisplayCapabilities(capabilities: DisplayCapabilities): void {
  const screens = capabilities.externalScreens;
  if (!['granted', 'prompt', 'denied', 'unsupported'].includes(capabilities.windowManagement) ||
      (screens !== null && (!Number.isInteger(screens) || screens < 0 || screens > 16)) || typeof capabilities.fullscreen !== 'boolean') {
    throw new Error('Capacités d’affichage invalides.');
  }
  if (capabilities.windowManagement !== 'granted' && screens !== null) throw new Error('Un nombre d’écrans exige une détection autorisée.');
}

const freeze = (availability: DisplayAvailability): DisplayAvailability => Object.freeze({ ...availability, actions: Object.freeze([...availability.actions]) });

/** Messages of section 5.5.3; the local window remains available in every case. */
export function displayAvailability(capabilities: DisplayCapabilities): DisplayAvailability {
  validateDisplayCapabilities(capabilities);
  switch (capabilities.windowManagement) {
    case 'granted':
      if (capabilities.externalScreens === null) return freeze({ status: 'detection-unavailable', message: 'Détection automatique indisponible', actions: ['move-window-manually', 'open-local-window', 'connect-device'] });
      if (capabilities.externalScreens === 0) return freeze({ status: 'no-external-screen', message: 'Aucun écran externe disponible', actions: ['retry', 'connect-device', 'open-local-window'] });
      return freeze({ status: 'screens-available', message: `${capabilities.externalScreens} écran(s) externe(s) détecté(s)`, actions: ['choose-screen', 'open-local-window'] });
    case 'prompt':
      return freeze({ status: 'permission-needed', message: 'Autorisation nécessaire pour détecter les écrans', actions: ['request-permission', 'open-local-window', 'connect-device'] });
    case 'denied':
    case 'unsupported':
      return freeze({ status: 'detection-unavailable', message: 'Détection automatique indisponible', actions: ['move-window-manually', 'open-local-window', 'connect-device'] });
  }
}

export const actionLabels: Readonly<Record<ProjectionAction, string>> = Object.freeze({
  'choose-screen': 'Choisir l’écran',
  'request-permission': 'Autoriser la détection des écrans',
  retry: 'Brancher un écran puis réessayer',
  'connect-device': 'Connecter un téléphone ou un ordinateur',
  'open-local-window': 'Ouvrir une fenêtre locale',
  'move-window-manually': 'Déplacer manuellement la fenêtre sur l’écran souhaité',
});

export function receiverAvailability(capabilities: ReceiverCapabilities): ReceiverAvailability {
  if (!capabilities.webRtc || !capabilities.canvasCapture) return Object.freeze({ available: false, message: 'Ce navigateur ne permet pas d’envoyer la vidéo de projection.' });
  if (!capabilities.secureOrigin) return Object.freeze({ available: false, message: 'Origine non sécurisée : démarrer le service local de réception configuré.' });
  if (capabilities.signaling === 'stopped') return Object.freeze({ available: false, message: 'Service local de réception arrêté : le démarrer pour connecter un appareil.' });
  if (capabilities.signaling === 'unreachable') return Object.freeze({ available: false, message: 'Service local de réception injoignable : vérifier le réseau et le pare-feu.' });
  return Object.freeze({ available: true, message: 'Connexion d’un appareil possible sur le réseau local.' });
}

/** A technical failure of detection is reported as such, never as an absence of screen. */
export function displayDetectionError(reason: string): DisplayAvailability {
  return freeze({ status: 'error', message: `Détection des écrans impossible : ${reason}`, actions: ['open-local-window', 'connect-device'] });
}

/** Physical connection help: the system provides the display link, the browser only sees exposed screens. */
export const physicalConnectionHelp = 'Brancher l’écran (HDMI, DisplayPort ou USB-C) et choisir « Étendre » dans les paramètres d’affichage du système (Windows : Win + P), puis réessayer. Le navigateur ne détecte pas les câbles ; un autre ordinateur relié en HDMI n’est pas un écran, et le Bluetooth seul ne transporte pas la vidéo.';
