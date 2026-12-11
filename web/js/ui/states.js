import { h, icon } from '../core/dom.js';

/** Estados de carregamento, vazio e erro — nunca deixam a tela "travada". */

export function emptyState(title = 'Nada por aqui ainda', text = '', action = null) {
  return h('div', { class: 'state' },
    h('div', { class: 'state-ico', html: icon('list') }),
    h('h3', {}, title),
    text ? h('p', {}, text) : null,
    action || null);
}
