import './receiver.css';
import { codeFromFragment } from '../domain/projection/receiverProtocol';
import { initialReceiverView, receiverActions, receiverViewStep } from '../domain/projection/receiverView';
import type { ReceiverView, ReceiverViewEvent } from '../domain/projection/receiverView';
import { createReceiverConnection } from '../infrastructure/network/projection/createReceiverConnection';

/**
 * Receiver page served by the local service. It shows the video and local commands only: no BabylonJS
 * scene, no régie control, no webcam/microphone/screen capture. Connection timeouts are bounded.
 */
const element = <T extends HTMLElement>(id: string) => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Élément #${id} absent de la page réceptrice.`);
  return found as T;
};
const root = element<HTMLElement>('receiver'), video = element<HTMLVideoElement>('video'), panel = element<HTMLElement>('panel');
const message = element<HTMLParagraphElement>('message'), form = element<HTMLFormElement>('code-form'), input = element<HTMLInputElement>('code');
const show = element<HTMLButtonElement>('show'), reconnect = element<HTMLButtonElement>('reconnect'), restart = element<HTMLButtonElement>('restart'), fullscreen = element<HTMLButtonElement>('fullscreen');

const connectTimeoutMs = 20_000;
const connection = createReceiverConnection({
  fetch: window.fetch.bind(window),
  createEventSource: (url) => new EventSource(url),
  createConnection: (configuration) => new RTCPeerConnection(configuration),
});
let state: ReceiverView = initialReceiverView;
let joined: Promise<void> | null = null;
/** True when the director must be told that an image is shown again (first image, after an interruption). */
let mustPresent = false;
let connectTimer: number | undefined;

function dispatch(event: ReceiverViewEvent): void {
  const next = receiverViewStep(state, event);
  if (next === state) return;
  const previous = state;
  state = next;
  if (state.phase === 'connecting' && previous.phase !== 'connecting') {
    window.clearTimeout(connectTimer);
    connectTimer = window.setTimeout(() => dispatch({ type: 'interrupted', reason: 'Délai de connexion dépassé : vérifier que cet appareil est sur le même réseau que la régie, puis Reconnecter.' }), connectTimeoutMs);
  }
  if (state.phase !== 'connecting') window.clearTimeout(connectTimer);
  if (state.phase === 'interrupted' || state.phase === 'connecting') mustPresent = true;
  if (state.phase === 'ended') { window.clearTimeout(connectTimer); connection.close(); video.srcObject = null; }
  render();
}

function render(): void {
  const actions = receiverActions(state);
  root.dataset.phase = state.phase;
  message.textContent = state.message;
  form.hidden = !actions.code;
  show.hidden = !actions.show;
  reconnect.hidden = !actions.reconnect;
  restart.hidden = state.phase !== 'ended';
  fullscreen.hidden = !actions.fullscreen;
  // The panel stays visible except while the video plays; never an image claimed live when interrupted.
  panel.hidden = state.phase === 'playing';
  video.hidden = state.phase !== 'playing' && state.phase !== 'needs-gesture';
}

/** Reports a presented frame once per (re)connection, from a real decoded video frame. */
function watchFrames(): void {
  const onFrame = () => {
    if (state.phase === 'ended') return;
    if (mustPresent && video.videoWidth > 0 && !video.paused) {
      mustPresent = false;
      dispatch({ type: 'playing' });
      void connection.send({ type: 'presented' }).catch(() => undefined);
    }
    schedule();
  };
  const schedule = () => {
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(onFrame);
    else window.setTimeout(onFrame, 100);
  };
  schedule();
}

async function play(): Promise<boolean> {
  try { await video.play(); return true; } catch { return false; }
}

connection.subscribe((event) => {
  switch (event.type) {
    case 'message': {
      const received = event.message;
      if (received.type === 'pairing') dispatch(received.status === 'awaiting-approval' ? { type: 'awaiting-approval' } : { type: 'refused', reason: received.reason });
      else if (received.type === 'approved') dispatch({ type: 'approved' });
      else if (received.type === 'revoked' || received.type === 'closed') dispatch({ type: 'ended', reason: received.reason });
      else if (received.type === 'paused') dispatch({ type: 'paused', reason: received.reason });
      else if (received.type === 'resumed') dispatch({ type: 'resumed' });
      return;
    }
    case 'stream':
      if (video.srcObject !== event.stream) video.srcObject = event.stream;
      void play().then((playing) => dispatch({ type: 'video', playing }));
      return;
    case 'network':
      if (event.state === 'disconnected' || event.state === 'failed') dispatch({ type: 'interrupted', reason: event.state === 'failed'
        ? 'Connexion directe impossible ou perdue : vérifier le réseau Wi-Fi/Ethernet (un réseau invité peut isoler les appareils), puis Reconnecter.'
        : 'Liaison réseau interrompue : attendre ou toucher « Reconnecter ».' });
      return;
    case 'lost':
      dispatch({ type: 'ended', reason: event.reason });
      return;
  }
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = input.value.trim();
  if (!/^\d{6}$/.test(code)) { message.textContent = 'Le code comporte six chiffres.'; return; }
  dispatch({ type: 'submit' });
  joined ??= connection.join();
  joined.then(() => connection.sendCode(code)).catch((error: unknown) => {
    joined = null;
    dispatch({ type: 'refused', reason: error instanceof Error ? error.message : 'Service de réception indisponible.' });
  });
});
show.addEventListener('click', () => { void play().then((playing) => { if (playing) dispatch({ type: 'video', playing: true }); }); });
reconnect.addEventListener('click', () => {
  dispatch({ type: 'reconnect' });
  if (state.phase === 'connecting') void connection.send({ type: 'reconnect' }).catch((error: unknown) => dispatch({ type: 'ended', reason: error instanceof Error ? error.message : 'Reconnexion impossible.' }));
});
restart.addEventListener('click', () => { history.replaceState(null, '', location.pathname); location.reload(); });
fullscreen.addEventListener('click', () => {
  const iosVideo = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
  if (root.requestFullscreen) void root.requestFullscreen().catch(() => iosVideo.webkitEnterFullscreen?.());
  else iosVideo.webkitEnterFullscreen?.();
});
document.addEventListener('fullscreenchange', () => { fullscreen.hidden = !!document.fullscreenElement || !receiverActions(state).fullscreen; });
window.addEventListener('pagehide', () => connection.close());

// The QR code carries the code in the fragment (never sent to the server); remove it from the address bar.
const prefilled = codeFromFragment(location.hash);
if (prefilled) { input.value = prefilled; history.replaceState(null, '', location.pathname); }
watchFrames();
render();
