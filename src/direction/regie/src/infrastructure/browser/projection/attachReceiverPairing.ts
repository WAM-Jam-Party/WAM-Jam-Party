import type { ReceiverLinkActions } from '../../../application/commands/receiverDestination';
import { encodeQr } from '../../../domain/projection/qrCode';

const svgNamespace = 'http://www.w3.org/2000/svg';

/** QR code as an SVG path with its four-module quiet zone; dark modules on a white background. */
export function qrSvg(document: Document, text: string, label: string): SVGSVGElement {
  const qr = encodeQr(text);
  const size = qr.size + 8;
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const background = document.createElementNS(svgNamespace, 'rect');
  background.setAttribute('width', String(size)); background.setAttribute('height', String(size)); background.setAttribute('fill', '#fff');
  const path = document.createElementNS(svgNamespace, 'path');
  let d = '';
  qr.modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  path.setAttribute('d', d); path.setAttribute('fill', '#000');
  svg.append(background, path);
  return svg;
}

/**
 * Complementary HTML view of the receiver session (the 3D keys AUTORISER / NOUVEAU CODE / REFUSER
 * remain the main commands): QR code, address to type, temporary code with its remaining time.
 * The code is displayed only; it is never logged.
 */
export function attachReceiverPairing(document: Document, actions: ReceiverLinkActions): () => void {
  const section = document.getElementById('receiver-pairing');
  if (!section) return () => undefined;
  const qr = section.querySelector<HTMLElement>('[data-receiver="qr"]');
  const address = section.querySelector<HTMLElement>('[data-receiver="address"]');
  const code = section.querySelector<HTMLElement>('[data-receiver="code"]');
  const status = section.querySelector<HTMLElement>('[data-receiver="status"]');
  const approve = section.querySelector<HTMLButtonElement>('[data-receiver="approve"]');
  const reject = section.querySelector<HTMLButtonElement>('[data-receiver="reject"]');
  const renew = section.querySelector<HTMLButtonElement>('[data-receiver="new-code"]');
  let shownLink: string | null = null;

  const refresh = () => {
    const state = actions.snapshot();
    const open = state.phase !== 'idle' && state.phase !== 'opening';
    section.hidden = state.phase === 'idle' && !state.notice;
    if (qr && shownLink !== state.link) {
      shownLink = state.link;
      qr.replaceChildren(...(state.link ? [qrSvg(document, state.link, 'QR code de la page réceptrice')] : []));
    }
    if (address) address.textContent = state.addresses.length ? state.addresses.join(' · ') : '';
    if (code) code.textContent = state.code ? `${state.code} · ${state.remainingSeconds} s` : '';
    if (status) status.textContent = state.candidate ? 'Un appareil a saisi le bon code : l’autoriser ?' : state.notice ?? (state.phase === 'live' ? 'Appareil autorisé : projection reçue.' : '');
    if (approve) { approve.hidden = !state.candidate; }
    if (reject) { reject.hidden = !state.candidate; }
    if (renew) { renew.hidden = !open; }
  };
  const run = (action: () => void) => () => { try { action(); } catch (error) { if (status) status.textContent = error instanceof Error ? error.message : 'Action impossible.'; } };
  const onApprove = run(() => actions.approve()), onReject = run(() => actions.reject()), onRenew = run(() => actions.newCode());
  approve?.addEventListener('click', onApprove);
  reject?.addEventListener('click', onReject);
  renew?.addEventListener('click', onRenew);
  const unsubscribe = actions.subscribe(refresh);
  refresh();
  return () => {
    unsubscribe();
    approve?.removeEventListener('click', onApprove);
    reject?.removeEventListener('click', onReject);
    renew?.removeEventListener('click', onRenew);
  };
}
