import { endSession } from '../api/provider.js';
import { h } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { renderHeader } from './header.js';
import { openSearch, closeSearch } from './search.js';
import { toast } from './toast.js';

/** Estrutura comum das telas: atmosfera + header + conteúdo. */

function openSearchOverlay() {
  openSearch({
    onPickChannel: (ch) => { router.go(`detalhe/live/${ch.id}`); },
    onPickTitle: (kind, item) => { router.go(`detalhe/${kind}/${item.id}`); },
  });
}

function logout() {
  endSession();
  closeSearch();
  toast('Sessão encerrada', { iconName: 'logout' });
  router.go('login', { replace: true });
}

export function buildScreen({ active = 'home', body, flush = false } = {}) {
  const header = renderHeader({
    active,
    user: store.catalog?.user,
    onSearch: openSearchOverlay,
    onLogout: logout,
  });

  const shell = h('div', { class: `shell ${flush ? 'shell--flush' : ''}` }, body);
  const el = h('div', { class: 'screen' },
    h('div', { class: 'atmosphere' }),
    header,
    shell);
  return el;
}

/** Header sólido ao rolar a página (evita texto sobre conteúdo). */
export function attachScrollHeader(rootEl) {
  const header = rootEl.querySelector('.header');
  const scroller = rootEl.querySelector('.shell-body') || rootEl.querySelector('.catalog-main');
  if (!header || !scroller) return;
  const apply = () => header.classList.toggle('is-solid', scroller.scrollTop > 12);
  scroller.addEventListener('scroll', apply, { passive: true });
  apply();
}
