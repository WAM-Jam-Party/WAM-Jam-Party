/**
 * State of the receiver page (phone or other computer). Pure reducer: the page only shows the video
 * and its local commands (code, Afficher, plein écran, Reconnecter); it never frames nor directs.
 * A disconnection never triggers a silent new pairing: reconnection is explicit and bounded.
 */
export type ReceiverPhase =
  | 'enter-code'         // waiting for the code shown by the director
  | 'checking'           // code sent, waiting for the director's answer
  | 'awaiting-approval'  // code accepted, the director has to authorise this device
  | 'connecting'         // authorised, WebRTC negotiation in progress
  | 'needs-gesture'      // video received but the browser requires a touch to play
  | 'playing'
  | 'interrupted'        // network lost or connection failed; « Reconnecter » is possible
  | 'paused'             // the régie paused its image (T24): nothing to do, it resumes by itself
  | 'ended';             // revoked, stopped by the director or service lost: a new code is needed

export interface ReceiverView {
  readonly phase: ReceiverPhase;
  readonly message: string;
  readonly reconnections: number;
}

export type ReceiverViewEvent =
  | { readonly type: 'submit' }
  | { readonly type: 'refused'; readonly reason: string }
  | { readonly type: 'awaiting-approval' }
  | { readonly type: 'approved' }
  | { readonly type: 'video'; readonly playing: boolean }
  | { readonly type: 'playing' }
  | { readonly type: 'interrupted'; readonly reason: string }
  | { readonly type: 'reconnect' }
  | { readonly type: 'paused'; readonly reason: string }
  | { readonly type: 'resumed' }
  | { readonly type: 'ended'; readonly reason: string };

export const maxReconnections = 3;

export const receiverMessages = Object.freeze({
  enterCode: 'Saisir le code à six chiffres affiché par le réalisateur.',
  checking: 'Vérification du code…',
  awaiting: 'Code accepté : en attente de l’autorisation du réalisateur.',
  connecting: 'Autorisé : connexion vidéo en cours…',
  gesture: 'Toucher « Afficher » pour lancer la vidéo.',
  playing: 'Projection reçue.',
  reconnecting: 'Reconnexion en cours…',
  noMoreRetries: 'Reconnexion impossible après plusieurs essais : demander un nouveau code au réalisateur.',
  paused: 'Image momentanément interrompue par la régie : elle reprendra automatiquement.',
});

export const initialReceiverView: ReceiverView = Object.freeze({ phase: 'enter-code', message: receiverMessages.enterCode, reconnections: 0 });

const view = (phase: ReceiverPhase, message: string, reconnections: number): ReceiverView => Object.freeze({ phase, message, reconnections });

/** Events that do not apply to the current phase are ignored (late or duplicated network messages). */
export function receiverViewStep(state: ReceiverView, event: ReceiverViewEvent): ReceiverView {
  if (state.phase === 'ended') return state;
  switch (event.type) {
    case 'submit':
      return state.phase === 'enter-code' ? view('checking', receiverMessages.checking, state.reconnections) : state;
    case 'refused':
      return state.phase === 'checking' || state.phase === 'awaiting-approval' ? view('enter-code', event.reason, state.reconnections) : state;
    case 'awaiting-approval':
      return state.phase === 'checking' ? view('awaiting-approval', receiverMessages.awaiting, state.reconnections) : state;
    case 'approved':
      return state.phase === 'awaiting-approval' ? view('connecting', receiverMessages.connecting, 0) : state;
    case 'video':
      if (state.phase !== 'connecting' && state.phase !== 'interrupted' && state.phase !== 'needs-gesture') return state;
      return event.playing ? view('playing', receiverMessages.playing, state.reconnections) : view('needs-gesture', receiverMessages.gesture, state.reconnections);
    case 'playing':
      return state.phase === 'needs-gesture' || state.phase === 'connecting' || state.phase === 'interrupted' ? view('playing', receiverMessages.playing, state.reconnections) : state;
    case 'interrupted':
      return state.phase === 'connecting' || state.phase === 'playing' || state.phase === 'needs-gesture' || state.phase === 'paused' ? view('interrupted', event.reason, state.reconnections) : state;
    // A paused image is never shown as live; the video comes back without any new pairing.
    case 'paused':
      return state.phase === 'playing' || state.phase === 'needs-gesture' ? view('paused', event.reason, state.reconnections) : state;
    case 'resumed':
      return state.phase === 'paused' ? view('playing', receiverMessages.playing, state.reconnections) : state;
    case 'reconnect':
      if (state.phase !== 'interrupted') return state;
      if (state.reconnections >= maxReconnections) return view('ended', receiverMessages.noMoreRetries, state.reconnections);
      return view('connecting', receiverMessages.reconnecting, state.reconnections + 1);
    case 'ended':
      return view('ended', event.reason, state.reconnections);
  }
}

/** Local commands offered by the page in each phase. */
export function receiverActions(state: ReceiverView): { readonly code: boolean; readonly show: boolean; readonly fullscreen: boolean; readonly reconnect: boolean } {
  return Object.freeze({
    code: state.phase === 'enter-code',
    show: state.phase === 'needs-gesture',
    fullscreen: state.phase === 'playing',
    reconnect: state.phase === 'interrupted' && state.reconnections < maxReconnections,
  });
}
