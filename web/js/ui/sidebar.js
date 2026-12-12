import { countsFor } from '../api/provider.js';
import { h, icon, debounce } from '../core/dom.js';
import { store } from '../core/store.js';

/**
 * Sidebar de categorias (TV, Filmes, Séries) com busca e contadores.
 * O contador de WATCH LIST é dinâmico (muda a cada favorito).
 */
export function renderSidebar({ kind, activeId, onSelect, placeholder = 'Pesquisa em categorias', parentheses = false, initialFilter }) {
  const cats = store.catalog?.[kind]?.categories || [];
  const list = h('div', { class: 'side-list' });

  const render = (filter = '') => {
    list.innerHTML = '';
    const q = filter.trim().toLowerCase();
    const visible = cats.filter(c => !q || (c.id !== 'all' && c.name.toLowerCase().includes(q)));
    if (!visible.length) {
      list.appendChild(h('div', { style: { padding: '1rem .5rem', fontSize: '.75rem', color: 'var(--txt-3)' } }, 'Nenhuma categoria encontrada.'));
      return;
    }
    const counts = countsFor(kind);
    for (const c of visible) {
      const n = counts.get(c.id) || 0;
      const count = parentheses ? `(${n.toLocaleString('pt-BR')})` : String(n);
      list.appendChild(h('button', {
        class: `side-cat ${c.id === activeId ? 'is-active' : ''} ${parentheses ? 'side-cat--inline' : ''}`,
        focusable: true,
        'data-cat': c.id,
        onClick: () => {
          activeId = c.id;
          for (const btn of list.children) btn.classList.toggle('is-active', btn.dataset.cat === activeId);
          onSelect(c.id);
        },
      }, h('span', { class: 'truncate' }, c.name), h('b', { class: 'side-count' }, count)));
    }
  };
  render(initialFilter);

  const input = h('input', {
    type: 'search', placeholder, focusable: true, value: initialFilter,
    onInput: debounce((e) => render(e.target.value), 90),
  });

  const el = h('aside', { class: 'sidebar' },
    h('div', { class: 'side-search' }, h('span', { html: icon('search') }), input),
    list);
  return el;
}

/**
 * Mantém os contadores da sidebar sincronizados com a watch list/favoritos
 * e pede o repaint da grade quando a categoria ativa depende dela.
 */
export function keepCountsFresh({ el, kind, getActive, repaint, parentheses = false }) {
  const render = () => {
    const counts = countsFor(kind);
    el.querySelectorAll('.side-cat[data-cat]').forEach((btn) => {
      const id = btn.dataset.cat;
      const n = counts.get(id) || 0;
      const count = parentheses ? `(${n.toLocaleString('pt-BR')})` : String(n);
      const b = btn.querySelector('.side-count');
      if (b) b.textContent = count;
    });
  };
  return store.subscribe((reason) => {
    if (reason !== 'watchlist') return;
    render();
    const active = getActive();
    if (active === 'watchlist' || active === 'fav') repaint();
  });
}
