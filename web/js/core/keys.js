/**
 * keys.js — navegação espacial por teclado/controle (setas, Enter, Esc).
 *
 * Qualquer elemento com [data-focus="1"] entra no mapa de foco. O algoritmo
 * escolhe o vizinho mais próximo na direção pressionada, ponderando distância
 * no eixo e desalinhamento no eixo perpendicular — o mesmo comportamento de
 * uma TV box / controle remoto.
 */
const SEL = '[data-focus="1"]';
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

function visible(node) {
  if (node.hidden || node.disabled) return false;
  const r = node.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(node);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
}

function candidates(scope) {
  // As setas navegam de card em card, não para a estrela de um favorito.
  // O atalho interno continua acessível por toque, Tab ou OK longo no card.
  return [...(scope || document).querySelectorAll(`${SEL}:not(.wl-btn)`)].filter(visible);
}

function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

function best(from, list, dir) {
  const c = center(from.getBoundingClientRect());
  let winner = null;
  let bestScore = Infinity;
  for (const node of list) {
    if (node === from || from.contains(node)) continue;
    const r = node.getBoundingClientRect();
    const p = center(r);
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    let main; let perp;
    if (dir === 'up') { main = -dy; perp = Math.abs(dx); }
    else if (dir === 'down') { main = dy; perp = Math.abs(dx); }
    else if (dir === 'left') { main = -dx; perp = Math.abs(dy); }
    else { main = dx; perp = Math.abs(dy); }
    if (main < 8) continue;                       // ignora quem está atrás
    const overlap = dir === 'up' || dir === 'down'
      ? Math.min(r.right, from.getBoundingClientRect().right) - Math.max(r.left, from.getBoundingClientRect().left)
      : Math.min(r.bottom, from.getBoundingClientRect().bottom) - Math.max(r.top, from.getBoundingClientRect().top);
    const alignBonus = overlap > 0 ? 0.55 : 1;
    const score = main + perp * 1.9 * alignBonus;
    if (score < bestScore) { bestScore = score; winner = node; }
  }
  return winner;
}

function focusEl(node) {
  node.focus({ preventScroll: true });
  // Uma única rolagem para os dois eixos. Em WebViews antigos, chamar
  // scrollBy no carrossel cancelava a descida até a linha focada.
  node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

// Um único gesto por vez, inclusive nas grades montadas sob demanda. O clique
// curto do ponteiro permanece nativo; Enter só ativa esses botões ao soltar.
function initLongPress() {
  let press;
  let skipClick = false;
  function cancel() {
    clearTimeout(press?.timer);
    press = null;
  }
  function start(target, source) {
    cancel();
    press = source;
    press.timer = setTimeout(() => {
      if (!target.isConnected || document.hidden || (press.key && press.key !== document.activeElement)) return cancel();
      press.held = true;
      if (!press.key) skipClick = true;
      target.dispatchEvent(new Event('hold'));
    }, 550);
  }
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.key !== 'Enter') return;
    const key = document.activeElement;
    const target = key?.closest('[data-hold]');
    if (!target && !press?.key) return;
    e.preventDefault();
    if (!e.repeat && !press?.key) start(target, { key });
  });
  addEventListener('keyup', e => {
    if (e.key !== 'Enter' || !press?.key) return;
    e.preventDefault();
    const { key, held } = press;
    cancel();
    if (!held && key.isConnected && key === document.activeElement) key.click();
  });
  addEventListener('pointerdown', e => {
    cancel();
    skipClick = false;
    const target = e.target.closest?.('[data-hold]');
    if (target && e.isPrimary && e.button === 0) start(target, { id: e.pointerId, x: e.clientX, y: e.clientY });
  }, true);
  function drag() {
    if (press && !press.key) { skipClick = true; cancel(); }
  }
  addEventListener('pointermove', e => {
    if (press && press.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) drag();
  }, true);
  addEventListener('scroll', drag, true);
  addEventListener('pointercancel', drag, true);
  addEventListener('pointerup', e => { if (press?.id === e.pointerId) cancel(); }, true);
  addEventListener('contextmenu', e => { if (e.target.closest?.('[data-hold]')) e.preventDefault(); });
  // O WebView pode sintetizar o clique sobre outro card, se o original saiu da lista.
  addEventListener('click', e => {
    if (!skipClick || !e.detail) return;
    skipClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
}

export function initKeyboard({ onEscape, onEnter } = {}) {
  initLongPress();
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const dir = ARROWS[e.key];
    const active = document.activeElement;
    const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');

    if (dir) {
      // setas verticais dentro de campo de texto continuam navegando;
      // horizontais ficam para o cursor do texto.
      if (typing && (dir === 'left' || dir === 'right')) return;
      const scope = document.querySelector('.users-layer, .search-overlay') || document.querySelector('.menu button')?.closest('.menu');
      const list = candidates(scope);
      if (!list.length) return;
      const from = active && active.matches?.(SEL) ? active : null;
      // A lista de categorias pode estar rolada muito abaixo da primeira
      // linha da grade (Favoritos/Watch List). Não usar distância espacial
      // global aqui: ela pode escolher a pesquisa ou o cabeçalho.
      const split = !scope && from?.closest('.shell-body--split');
      if (split && dir === 'right' && from.matches('.side-cat')) {
        const main = split.querySelector('.catalog-main');
        const area = main?.getBoundingClientRect();
        const cards = [...main.querySelectorAll(`.grid > ${SEL}:not(.wl-btn)`)].filter(visible);
        const inView = cards.filter(card => {
          const r = card.getBoundingClientRect();
          return r.bottom > area.top && r.top < area.bottom;
        });
        const options = inView.length ? inView : cards;
        if (options.length) {
          const left = Math.min(...options.map(card => card.getBoundingClientRect().left));
          const y = center(from.getBoundingClientRect()).y;
          const firstColumn = options.filter(card => Math.abs(card.getBoundingClientRect().left - left) < 2);
          firstColumn.sort((a, b) => Math.abs(center(a.getBoundingClientRect()).y - y) - Math.abs(center(b.getBoundingClientRect()).y - y));
          focusEl(firstColumn[0]);
        }
        e.preventDefault();
        return;
      }
      if (split && dir === 'left' && from?.matches(`.grid > ${SEL}`)) {
        const grid = from.parentElement;
        const box = from.getBoundingClientRect();
        const hasLeft = [...grid.children].some(node => {
          if (node === from || !node.matches(SEL) || !visible(node)) return false;
          const r = node.getBoundingClientRect();
          return r.right <= box.left + 2 && r.bottom > box.top && r.top < box.bottom;
        });
        const category = split.querySelector('.side-cat.is-active');
        if (!hasLeft && category) { e.preventDefault(); focusEl(category); return; }
      }
      // Ao subir, preferir a linha anterior, mesmo que esteja fora da tela.
      // O cabeçalho fixo só deve receber foco quando não há linha acima.
      const group = dir === 'up' && from?.closest('.grid, .shell--home .shell-body');
      const local = group && best(from, list.filter(node => group.contains(node)), dir);
      const target = local || (from && best(from, list, dir));
      e.preventDefault();
      if (target) focusEl(target);
      else if (!from) focusEl(list[0]);
      return;
    }

    if (e.key === 'Escape') {
      if (onEscape?.() === true) { e.preventDefault(); }
      return;
    }

    if ((e.key === 'Enter' || e.key === ' ') && active && active.matches?.(SEL) && active.tagName !== 'INPUT') {
      if (onEnter?.(active) === true) { e.preventDefault(); return; }
      // Enter "clica" de verdade: funciona em botão, link e card
      e.preventDefault();
      active.click();
    }
  });

  // mantém a classe visual de foco em sincronia
  addEventListener('focusin', (e) => {
    document.querySelectorAll('.is-focus').forEach((n) => n.classList.remove('is-focus'));
    if (e.target?.matches?.(SEL)) e.target.classList.add('is-focus');
  });
}
