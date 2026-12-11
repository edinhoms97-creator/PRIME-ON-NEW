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
  return [...(scope || document).querySelectorAll(SEL)].filter(visible);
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

function focusEl(node, { scroll = true } = {}) {
  if (!node) return;
  if (document.activeElement && document.activeElement !== document.body) {
    document.activeElement.classList.remove('is-focus');
  }
  node.classList.add('is-focus');
  node.focus({ preventScroll: true });
  if (scroll) {
    const scroller = node.closest('.rail');
    if (scroller) {
      scroller.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const r = node.getBoundingClientRect();
      const s = scroller.getBoundingClientRect();
      if (r.left < s.left + 8) scroller.scrollBy({ left: r.left - s.left - 24, behavior: 'smooth' });
      else if (r.right > s.right - 8) scroller.scrollBy({ left: r.right - s.right + 24, behavior: 'smooth' });
    } else {
      node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }
}

function focusFirst(root) {
  const list = candidates(root);
  if (list.length) focusEl(list[0], { scroll: false });
}

export function initKeyboard({ onEscape, onEnter } = {}) {
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const dir = ARROWS[e.key];
    const active = document.activeElement;
    const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');

    if (dir) {
      // setas verticais dentro de campo de texto continuam navegando;
      // horizontais ficam para o cursor do texto.
      if (typing && (dir === 'left' || dir === 'right')) return;
      const scope = document.querySelector('.search-overlay') || document.querySelector('.menu button')?.closest('.menu');
      const list = candidates(scope);
      if (!list.length) return;
      const from = active && active.matches?.(SEL) ? active : null;
      const target = from ? best(from, list, dir) : null;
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
