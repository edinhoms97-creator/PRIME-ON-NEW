import { nowPlaying, guideWindow } from '../api/xtream.js';
import { h, clear, clamp } from '../core/dom.js';
import { clock, range } from './guide.js';
import { control, focus } from './player-controls.js';

const date = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

/** Programação do sinal em tela cheia. Não usa o cursor da lista como canal no ar. */
export class LivePanel {
  constructor(subtitle, menu, wake) {
    this.subtitle = subtitle;
    this.menu = menu;
    this.clock = h('time');
    this.up = control('Subir programação', 'up', () => this.scroll(-1), 'mini');
    this.down = control('Descer programação', 'chevronDown', () => this.scroll(1), 'mini');
    this.rows = h('div', { class: 'epg-rows', onScroll: () => { this.syncArrows(); wake(); } });
    this.resize = new ResizeObserver(() => this.syncArrows());
    this.resize.observe(this.rows);
    this.el = h('section', { class: 'player-epg', 'aria-label': 'EPG — Programação' },
      h('header', {}, h('b', {}, 'EPG • PROGRAMAÇÃO'), h('span', { class: 'epg-hint' }, 'Rolar para ver mais'),
        h('span', { class: 'spacer' }), this.up, this.down), this.rows);
    this.toggle = control('EPG', 'epg', () => this.show(this.el.hidden), 'pill epg-toggle', 'EPG');
    this.show(true);
  }

  show(on) {
    this.el.hidden = !on;
    this.toggle.setAttribute('aria-pressed', String(on));
    this.toggle.querySelector('.plabel').textContent = `EPG (${on ? 'ativo' : 'inativo'})`;
  }

  set(channel, entries, loading) {
    if (this.channel !== channel) {
      this.channel = channel;
      this.signature = '';
      this.rows.scrollTop = 0;
    }
    this.entries = entries;
    this.loading = loading;
    this.tick(true);
  }

  tick(updated = false) {
    const now = Date.now();
    const time = clock.format(now);
    const minute = this.clock.textContent !== time;
    if (minute) this.clock.textContent = time;
    if (updated || minute || (this.transition && now >= this.transition)) {
      const rows = guideWindow(this.entries, now);
      this.current = nowPlaying(rows, now);
      const next = rows.find(row => row.start > now);
      this.transition = Math.min(this.current?.end || Infinity, next?.start || Infinity);
      this.subtitle.textContent = this.current?.title || (this.loading ? 'Consultando programação…' : 'Sem programação agora');
      const signature = JSON.stringify([rows, this.current?.start, this.loading, date.format(now)]);
      if (this.signature !== signature) {
        this.signature = signature;
        this.paint(rows, next, now);
      }
    }
    if (this.bar) {
      const { start, end } = this.current;
      this.bar.style.width = `${clamp((now - start) / (end - start), 0, 1) * 100}%`;
    }
  }

  paint(entries, next, now) {
    const active = this.rows.contains(document.activeElement) ? document.activeElement.dataset.slot : null;
    const scroll = this.rows.scrollTop;
    clear(this.rows);
    this.bar = null;
    for (const entry of entries) {
      const current = !entry.start || entry.start <= now;
      const time = range(entry, now);
      const day = entry.start && date.format(entry.start);
      const stamp = [day && day !== date.format(now) ? day : '', time].filter(Boolean).join(' • ');
      const label = current ? 'Agora' : entry === next ? 'A seguir' : '';
      let progress = null;
      if (current && entry.start && entry.end > entry.start) {
        this.bar = h('i');
        progress = h('div', { class: 'epg-progress' }, this.bar);
      }
      this.rows.appendChild(h('button', {
        class: `epg-program${current ? ' is-current' : ''}`, 'data-slot': entry.start || 0,
        onClick: () => this.menu.open('program', this.channel.name, [
          h('h3', {}, entry.title), h('p', {}, stamp), h('p', {}, entry.desc || ''),
        ]),
      }, h('span', { class: 'epg-line truncate' }, label && h('b', {}, label + ': '),
        stamp && h('time', {}, stamp + ' | '), entry.title), progress));
    }
    if (!next) {
      const note = this.loading ? 'Consultando programação…' : entries.length
        ? 'O canal não informou os próximos programas.' : 'Programação indisponível no momento.';
      this.rows.appendChild(h('p', { class: 'epg-empty' }, note));
    }
    this.rows.scrollTop = scroll;
    this.syncArrows();
    if (active != null) focus(this.rows.querySelector(`[data-slot="${active}"]`) || this.first() || this.toggle);
  }

  syncArrows() {
    if (!this.rows.clientHeight) return;
    const max = this.rows.scrollHeight - this.rows.clientHeight;
    this.el.classList.toggle('is-short', max < 2);
    this.up.disabled = this.rows.scrollTop < 1;
    this.down.disabled = this.rows.scrollTop >= max - 1;
  }

  destroy() { this.resize.disconnect(); }

  first() { return this.rows.querySelector('button'); }

  scroll(step) {
    const first = this.first();
    if (first) this.rows.scrollTop += step * first.offsetHeight;
    this.syncArrows();
  }

  // A barra de rolagem e o DPAD funcionam independentemente da sintonia.
  move(key, center) {
    const active = document.activeElement;
    if (!this.el.contains(active)) return false;
    const up = key === 'ArrowUp';
    if (key === 'ArrowLeft') focus(active === this.down ? this.up : center);
    else if (key === 'ArrowRight') focus(active === this.up ? this.down : center);
    else if (active === this.up || active === this.down) focus(up ? center : this.first());
    else {
      const sibling = up ? active.previousElementSibling : active.nextElementSibling;
      focus(sibling?.matches('button') ? sibling : up ? center : this.toggle);
    }
    return true;
  }
}
