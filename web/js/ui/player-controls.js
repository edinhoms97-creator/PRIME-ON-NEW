import { h, icon, clamp, clear } from '../core/dom.js';

// Ícones exclusivos do reprodutor. Nenhum texto do painel vira marcação.
const paths = {
  play: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  rewind: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/>',
  forward: '<path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ratio: '<path d="M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6"/>',
  speed: '<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/>',
  cc: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 10a2.6 2.6 0 1 0 0 4M17 10a2.6 2.6 0 1 0 0 4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.65 2.4 1.9.78L19 4l2 3-1.6 2.1.6 1.9 2 1v2l-2.5.7-.8 1.8.9 2.3-2.8 2-2-1.2-1.8.6-.7 1.8h-2.6l-.9-2.4-1.8-.8-2.4.8L3 17l1.1-2.3-.7-1.8L2 12V9.5l2.6-.8.8-1.8-.8-2.1 2.9-2L9.3 4z"/>',
  epg: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M8.5 15.5l2 2 4-4.5"/>',
  episodes: '<path d="M4 6h16M4 12h16M4 18h16M9 4v4"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
};

export function glyph(name) {
  if (!paths[name]) return icon(name);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

export function control(label, image, action, cls = '', text = '') {
  return h('button', { class: `pbtn ${cls}`, title: label, 'aria-label': label, onClick: action },
    { html: glyph(image) }, text && h('span', { class: 'plabel' }, text));
}

export function fmt(value) {
  const seconds = Math.max(0, Math.floor(value || 0));
  const hours = Math.floor(seconds / 3600);
  const pad = n => String(n).padStart(2, '0');
  return `${hours ? `${hours}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

export function focus(node) {
  if (!node || node.disabled) return;
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function available(root) {
  return [...root.querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(n => n.offsetWidth);
}

/** O controle nativo mantém os gestos de toque, arraste e acessibilidade.
 * Só o change confirma uma busca; ticks do decoder não movem a prévia do dedo. */
export class Timeline {
  constructor(commit, wake) {
    this.now = h('span');
    this.end = h('span');
    this.fill = h('i', { class: 'seek-fill' });
    this.buffer = h('i', { class: 'seek-buffer' });
    this.knob = h('i', { class: 'seek-knob' });
    this.preview = h('div', { class: 'seek-preview', 'aria-hidden': 'true' });
    const hover = e => {
      const r = this.input.getBoundingClientRect();
      this.previewAt(this.dragging ? +this.input.value : this.duration * clamp((e.clientX - r.left) / r.width, 0, 1));
    };
    const hide = () => { this.preview.textContent = ''; };
    this.input = h('input', {
      class: 'seek-input', type: 'range', min: '0', max: '0', step: '0.1', value: '0', 'aria-label': 'Progresso',
      onPointermove: hover, onPointerdown: hover, onPointerup: hide, onPointerleave: hide,
      onInput: e => {
        this.dragging = true;
        this.paint(+e.target.value);
        this.previewAt(+e.target.value);
        wake();
      },
      onChange: e => { this.dragging = false; hide(); commit(+e.target.value); },
      onPointercancel: () => { this.dragging = false; hide(); this.paint(this.current); wake(); },
    });
    this.el = h('div', { class: 'seek-times' }, this.now,
      h('div', { class: 'seek' }, this.buffer, this.fill, this.knob, this.input, this.preview), this.end);
  }

  percent(t) { return `${this.duration ? clamp(t / this.duration, 0, 1) * 100 : 0}%`; }

  previewAt(t) {
    if (!this.duration) return;
    this.preview.style.left = this.percent(t);
    this.preview.textContent = fmt(t);
  }

  paint(t) {
    this.fill.style.width = this.knob.style.left = this.percent(t);
    this.now.textContent = fmt(t);
    this.input.setAttribute('aria-valuetext', `${fmt(t)} de ${fmt(this.duration)}`);
    if (!this.dragging) this.input.value = t;
  }

  update(current, duration, buffered) {
    this.current = current;
    this.duration = duration;
    this.end.textContent = duration ? fmt(duration) : '–:––';
    this.buffer.style.width = this.percent(buffered);
    this.input.max = duration;
    this.input.disabled = !duration;
    if (!this.dragging) this.paint(current);
  }
}

export class PhoneSlider {
  constructor(name, label, value, change, mute) {
    this.change = change;
    this.fill = h('i');
    this.percent = h('span', { class: 'level-pct' });
    this.mute = mute && control('Silenciar', 'volume', mute, 'level-icon');
    this.input = h('input', {
      type: 'range', min: '0', max: '1', value, step: '0.01', 'aria-label': label, 'aria-orientation': 'vertical',
      onInput: event => change(+event.target.value),
    });
    this.el = h('div', { class: 'player-level ' + name },
      this.mute || h('span', { class: 'level-icon', html: glyph('sun') }),
      h('span', { class: 'level-label' }, label),
      h('div', { class: 'level-track' }, this.fill, this.percent, this.input));
    this.el.addEventListener('wheel', e => {
      e.preventDefault();
      this.step(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    this.paint(value);
  }

  step(direction) { this.change(clamp(Math.round((+this.input.value + .05 * direction) * 100) / 100, 0, 1)); }

  paint(value) {
    const text = `${Math.round(value * 100)}%`;
    this.input.value = value;
    this.input.setAttribute('aria-valuetext', text);
    this.fill.style.height = this.percent.style.bottom = text;
    this.percent.textContent = text;
    if (this.mute) {
      this.mute.innerHTML = glyph(value > 0 ? 'volume' : 'mute');
      this.mute.title = value > 0 ? 'Silenciar' : 'Ativar som';
      this.mute.setAttribute('aria-label', this.mute.title);
    }
  }
}

/** Uma única camada de opções para os três modos. Não usar .menu da Home. */
export class PlayerMenu {
  constructor(root, wake) {
    this.root = root;
    this.wake = wake;
    this.body = h('div', { class: 'pmenu-body' });
    this.heading = h('h2', { id: 'pmenu-title' });
    this.closeButton = control('Fechar menu', 'close', () => this.close(), 'mini');
    this.panel = h('section', { class: 'pmenu', role: 'dialog', 'aria-labelledby': 'pmenu-title', 'aria-modal': 'true' },
      h('header', {}, this.heading, this.closeButton), this.body);
    this.layer = h('div', { class: 'pmenu-layer', onClick: e => { if (e.target === this.layer) this.close(); } }, this.panel);
  }

  option(label, action, selected, value) {
    return h('button', {
      class: 'pmenu-option', 'data-value': value, 'aria-pressed': selected == null ? null : String(selected),
      onClick: () => { this.close(); action(); },
    }, h('span', {}, label), selected && { html: icon('check') });
  }

  open(type, title, items, shiftSeason = null) {
    if (!this.type) this.source = document.activeElement;
    this.type = this.panel.dataset.type = type;
    this.shiftSeason = shiftSeason;
    this.heading.textContent = title;
    clear(this.body);
    this.body.append(...items);
    this.body.scrollTop = 0;
    if (!this.layer.isConnected) this.root.appendChild(this.layer);
    this.wake();
    focus(this.body.querySelector('[aria-pressed=true]') || this.body.querySelector('.pmenu-option') || this.closeButton);
  }

  close(restore = true) {
    if (!this.type) return;
    this.layer.remove();
    this.type = this.shiftSeason = null;
    clear(this.body);
    if (restore) {
      focus(this.source?.offsetWidth ? this.source : this.root);
      this.wake();
    }
  }

  key(k, reverse) {
    const active = document.activeElement;
    if (k === 'Enter' || k === ' ') return active?.click();
    const across = k === 'ArrowLeft' || k === 'ArrowRight';
    const prev = k === 'ArrowLeft' || k === 'ArrowUp' || (k === 'Tab' && reverse);
    if (across && this.shiftSeason) return this.shiftSeason(prev ? -1 : 1);
    if (!this.body.querySelector('button') && (k === 'ArrowUp' || k === 'ArrowDown')) {
      this.body.scrollTop += (prev ? -1 : 1) * this.body.clientHeight * .75;
      return;
    }
    const items = available(this.panel);
    if (k === 'Home' || k === 'End') return focus(items[k === 'Home' ? 0 : items.length - 1]);
    if (k === 'Tab' || k.startsWith('Arrow')) {
      const index = items.indexOf(active) + (prev ? -1 : 1);
      focus(items[(index + items.length) % items.length]);
    }
  }
}
