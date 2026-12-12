import { h, icon } from '../core/dom.js';
import { brandLogo } from './brand.js';

/** Estados de carregamento, vazio e erro — nunca deixam a tela "travada". */

export function loadingScreen(text = 'Conectando ao painel…') {
  return h('div', { class: 'screen loading-screen', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'login' },
      h('div', { class: 'login-card', style: { textAlign: 'center', animation: 'none' } },
        h('div', { class: 'login-title' }, brandLogo(), 'PRIME ON'),
        h('div', { style: { display: 'grid', placeItems: 'center', gap: '1rem', padding: '1.5rem 0 .5rem' } },
          h('div', { class: 'spinner', style: { width: '1.6rem', height: '1.6rem', borderColor: 'rgba(255,255,255,.2)', borderTopColor: '#fff' } }),
          h('p', { style: { fontSize: '.8125rem', color: 'var(--txt-3)' } }, text)))));
}

export function emptyState(title = 'Nada por aqui ainda', text = '', action = null) {
  return h('div', { class: 'state' },
    h('div', { class: 'state-ico', html: icon('list') }),
    h('h3', {}, title),
    text ? h('p', {}, text) : null,
    action || null);
}
