import { qs, icon } from '../core/dom.js';

let host;

/** Toast curto no rodapé (feedback de watch list, erros leves, zapping). */
export function toast(message, { iconName = 'check', ms = 2600 } = {}) {
  host = host || qs('#toasts');
  if (!host) return;
  const node = document.createElement('div');
  node.className = 'toast';
  node.innerHTML = `${icon(iconName)}<span></span>`;
  node.querySelector('span').textContent = message;
  host.appendChild(node);
  const close = () => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 220);
  };
  setTimeout(close, ms);
  return close;
}
