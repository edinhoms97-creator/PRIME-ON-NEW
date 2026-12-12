import { h } from '../core/dom.js';

// A marca por extenso já está ao lado da imagem nas três telas.
export function brandLogo() {
  return h('img', { class: 'brand-logo', src: './assets/img/prime-on-logo.png', alt: '', draggable: 'false' });
}

/** A abertura é local e não bloqueia a restauração da sessão ou da playlist. */
export function dismissSplash() {
  const splash = document.getElementById('splash');
  // Não prender o usuário na abertura se a imagem ou a animação falhar.
  const limit = setTimeout(remove, 2500);
  function remove() {
    clearTimeout(limit);
    splash.remove();
  }
  splash.addEventListener('animationend', remove, { once: true });
  splash.decode().then(() => splash.classList.add('is-ready'), remove);
}
