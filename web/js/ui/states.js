import { h, icon } from '../core/dom.js';

/** Estados de carregamento, vazio e erro — nunca deixam a tela "travada". */

export function skeletonGrid(kind = 'channels', count = 10) {
  const cls = kind === 'channels' ? 'skl skl-card' : 'skl skl-poster';
  return h('div', { class: `grid ${kind === 'channels' ? 'grid-channels' : 'grid-posters'}` },
    Array.from({ length: count }, () => h('div', { class: cls })));
}

function skeletonRails() {
  return h('div', { class: 'rail-section' },
    h('div', { class: 'skl skl-line', style: { width: '9rem', height: '1.2rem', marginBottom: '1rem' } }),
    h('div', { class: 'rail' },
      Array.from({ length: 6 }, () => h('div', { class: 'tile-card' },
        h('div', { class: 'skl', style: { aspectRatio: '185/195', borderRadius: '.7rem' } }),
        h('div', { class: 'skl skl-line', style: { width: '70%' } })))));
}

export function emptyState(title = 'Nada por aqui ainda', text = '', action = null) {
  return h('div', { class: 'state' },
    h('div', { class: 'state-ico', html: icon('list') }),
    h('h3', {}, title),
    text ? h('p', {}, text) : null,
    action || null);
}

function errorState(err, onRetry) {
  const code = err?.code || 'error';
  const labels = {
    network: 'Falha de conexão',
    timeout: 'Servidor sem resposta',
    http: 'Erro no servidor',
    parse: 'Resposta inesperada',
    auth: 'Acesso negado',
    empty: 'Catálogo vazio',
  };
  const hints = {
    network: 'Se o app roda no navegador, o painel precisa liberar CORS (Access-Control-Allow-Origin). No APK o acesso costuma funcionar direto.',
    timeout: 'Confira a URL do painel e tente novamente.',
    http: 'Verifique se a URL aponta para o player_api.php do provedor.',
    auth: 'Confira usuário, senha e a validade da sua assinatura.',
  };
  return h('div', { class: 'state' },
    h('div', { class: 'state-ico', html: icon(code === 'network' || code === 'timeout' ? 'wifiOff' : 'info') }),
    h('h3', {}, labels[code] || 'Não foi possível carregar'),
    h('p', {}, err?.message || 'Tente novamente.'),
    hints[code] ? h('p', { style: { color: 'var(--txt-4)', fontSize: '.75rem' } }, hints[code]) : null,
    onRetry ? h('button', { class: 'btn btn-primary btn-sm', focusable: true, onClick: onRetry },
      h('span', { html: icon('retry') }), 'Tentar novamente') : null);
}

function loadingLine(text = 'Carregando catálogo…') {
  return h('div', { class: 'state', style: { padding: '3rem 1rem' } },
    h('div', { class: 'spinner', style: { borderColor: 'rgba(255,255,255,.2)', borderTopColor: '#fff' } }),
    h('p', {}, text));
}
