import { countsFor, getProvider, listFor } from '../api/provider.js';
import { guideWindow, nowPlaying } from '../api/xtream.js';
import { EPG_WINDOW } from '../core/cache.js';
import { clear, h } from '../core/dom.js';
import { store } from '../core/store.js';
import { artwork } from './cards.js';
import { visibleGuide } from './grid.js';

export const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const calendar = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
const rowHeight = 4.6; // rem, incluindo a distância entre linhas

export function range(entry, now) {
  if (!entry) return '';
  const end = entry.end && entry.end <= now + EPG_WINDOW ? clock.format(entry.end) : '';
  if (!entry.start) return end ? `Até ${end}` : '';
  return [clock.format(entry.start), end].filter(Boolean).join(' – ');
}

function logo(ch) {
  return h('span', { class: 'guide-logo' }, artwork([ch.logo, ...(ch.otherImages || [])], '', false, true), h('span', {}, ch.name.slice(0, 3)));
}

/** Guia e tela cheia compartilham o mesmo quadro, inclusive no WebView.
 * Não mover o <video> entre pais: isso reiniciaria alguns transportes. */
export class ChannelGuide {
  constructor(frame, spinner, { select, expand, back, program }) {
    this.provider = getProvider();
    this.select = select;
    this.expand = expand;
    this.back = back;
    this.program = program;
    const counts = countsFor('live');
    this.categories = store.catalog.live.categories.filter(c => counts.get(c.id));
    this.generation = 0;
    this.brand = h('span', { class: 'guide-brand', role: 'link', tabindex: '0', title: 'Voltar', onClick: back }, 'PRIME ON');
    this.clock = h('time', { class: 'guide-clock' });
    this.date = h('span', { class: 'guide-date' });
    const header = h('header', { class: 'guide-head' }, this.brand,
      h('span', { class: 'guide-live' }, 'AO VIVO', h('i', { class: 'pulse' })),
      h('div', { class: 'spacer' }), this.clock, this.date);
    this.track = h('div', { class: 'guide-track' });
    this.channels = h('div', {
      class: 'guide-channels', role: 'listbox', tabindex: '0', 'aria-label': 'Canais', onScroll: () => this.renderRows(),
    }, this.track);
    this.categoryLabel = h('div', {
      class: 'guide-category truncate', role: 'slider', tabindex: '0', 'aria-label': 'Categoria',
      'aria-valuemin': '1', 'aria-valuemax': String(this.categories.length), 'aria-orientation': 'horizontal',
      'aria-disabled': String(this.categories.length < 2), title: 'Pasta anterior ou próxima (← →)',
      onClick: e => {
        this.focus(this.categoryLabel);
        const box = this.categoryLabel.getBoundingClientRect();
        this.shiftCategory(e.clientX < box.left + box.width / 2 ? -1 : 1);
      },
    });
    this.status = h('span', { class: 'guide-status', role: 'status' });
    this.screen = h('div', {
      class: 'guide-screen', tabindex: '0', 'aria-label': 'Vídeo ao vivo em tela cheia',
      onClick: e => {
        if (!this.preview) return;
        e.stopPropagation();
        this.expand();
      },
    }, frame, spinner, this.status);
    this.now = h('p', { class: 'guide-now' });
    this.time = h('p', { class: 'guide-range' });
    this.name = h('h2', { class: 'guide-name truncate' });
    this.card = h('div', { class: 'guide-card' }, this.name, this.now, this.time);
    this.schedule = h('section', { class: 'guide-epg', 'aria-label': 'Programação', tabindex: '-1' });
    this.el = h('div', { class: 'guide' }, header,
      h('div', { class: 'guide-body' },
        h('aside', { class: 'guide-left' }, this.categoryLabel, this.channels),
        h('div', { class: 'guide-right' }, h('div', { class: 'guide-top' }, this.screen, this.card), this.schedule)));
    if (this.provider.kind !== 'demo') {
      this.summaries = visibleGuide(this.provider, (row, ch, entries) => {
        if (ch === this.highlighted && this.summary) return;
        const active = nowPlaying(entries);
        row.querySelector('.guide-summary').textContent = active?.title || entries[0]?.title || 'Sem programação';
      });
    }
    this.resize = new ResizeObserver(() => this.follow());
    this.resize.observe(this.channels);
    this.interval = setInterval(() => {
      if (document.hidden) return;
      this.updateClock();
      if (this.channel !== this.highlighted) this.showProgram(nowPlaying(this.onAir));
      this.load();
    }, 60000);
    this.updateClock();
  }

  get preview() { return !!this.el.closest('.is-preview'); }
  get highlighted() { return this.list[this.cursor]; }

  updateClock() {
    const now = new Date();
    this.clock.textContent = clock.format(now);
    this.date.textContent = calendar.format(now);
  }

  shiftCategory(step) {
    if (this.categories.length < 2) return;
    this.category = (this.category + step + this.categories.length) % this.categories.length;
    const list = listFor('live', this.categories[this.category].id);
    if (list.length) this.browse(list, 0);
  }

  // O canal sintonizado pertence ao player. O cursor do guia pode estar
  // em outro canal ou até em outra pasta sem interromper a transmissão.
  setChannel(list, index, categoryId) {
    this.category = Math.max(0, this.categories.findIndex(cat => cat.id === categoryId));
    this.channel = list[index];
    this.onAir = [];
    this.status.textContent = '';
    this.card.querySelector('.guide-logo')?.remove();
    this.card.prepend(logo(this.channel));
    this.name.textContent = this.channel.name;
    this.browse(list, index, true);
    if (this.preview) this.focus(this.channels);
  }

  choose(index) {
    // Tocar na linha que já está no ar expande sem reiniciar a mídia.
    if (index !== this.cursor && this.list[index].id === this.channel.id) this.browse(this.list, index, true);
    this.select(this.list, index, this.categories[this.category].id);
  }

  browse(list, index, immediate = false) {
    this.cursor = index;
    if (this.list !== list) {
      this.list = list;
      this.categoryLabel.textContent = this.categories[this.category].name;
      this.categoryLabel.setAttribute('aria-valuenow', String(this.category + 1));
      this.categoryLabel.setAttribute('aria-valuetext', this.categoryLabel.textContent);
      for (const row of this.track.children) this.summaries?.unobserve(row);
      clear(this.track);
      this.track.style.height = `${rowHeight * list.length}rem`;
      this.channels.scrollTop = 0;
    }
    this.generation++;
    clearTimeout(this.epgTimer);
    this.signature = '';
    this.schedule.scrollTop = 0;
    const { epg } = this.highlighted;
    const cached = this.highlighted === this.channel && this.onAir.length ? this.onAir : null;
    this.paint(cached || (epg ? [epg] : []), true);
    this.follow();
    // A repetição das setas adia apenas a consulta do EPG, nunca a reprodução.
    if (immediate) this.load();
    else this.epgTimer = setTimeout(() => this.load(), 240);
  }

  // Só criar linhas próximas à área visível, mesmo ao abrir no meio de uma
  // playlist grande. O foco do controle permanece na lista, não nos nós reciclados.
  follow() {
    if (!this.list || !this.preview) return;
    const height = this.track.getBoundingClientRect().height / this.list.length;
    const top = this.cursor * height;
    const bottom = top + height - this.channels.clientHeight;
    if (top < this.channels.scrollTop) this.channels.scrollTop = top;
    else if (bottom > this.channels.scrollTop) this.channels.scrollTop = bottom;
    this.renderRows();
  }

  renderRows() {
    if (!this.list || !this.preview) return;
    const height = this.track.getBoundingClientRect().height / this.list.length;
    if (!height) return;
    const first = Math.max(0, Math.floor(this.channels.scrollTop / height) - 3);
    const end = Math.min(this.list.length, Math.ceil((this.channels.scrollTop + this.channels.clientHeight) / height) + 3);
    const mounted = new Map();
    for (const row of [...this.track.children]) {
      const i = Number(row.dataset.index);
      if (i >= first && i < end) mounted.set(i, row);
      else { this.summaries?.unobserve(row); row.remove(); }
    }
    for (let i = first; i < end; i++) {
      const ch = this.list[i];
      let row = mounted.get(i);
      if (!row) {
        row = h('div', {
          class: 'guide-channel', id: `guide-${i}`, role: 'option', 'data-index': i,
          'aria-posinset': i + 1, 'aria-setsize': this.list.length,
          style: { top: `${i * rowHeight}rem`, height: `${rowHeight - .42}rem` },
          onClick: () => this.choose(i),
        }, h('span', { class: 'guide-num' }, String(ch.num).padStart(3, '0')), logo(ch),
        h('div', { class: 'guide-info' }, h('b', { class: 'truncate' }, ch.name),
          h('span', { class: 'guide-summary truncate' }, ch.epg?.title || 'Sem programação')));
        this.track.appendChild(row);
        this.summaries?.observe(row, ch);
      }
      row.setAttribute('aria-selected', String(ch.id === this.channel.id));
      row.classList.toggle('is-cursor', i === this.cursor);
      if (i === this.cursor && this.summary) row.querySelector('.guide-summary').textContent = this.summary;
    }
    if (first <= this.cursor && this.cursor < end) this.channels.setAttribute('aria-activedescendant', `guide-${this.cursor}`);
    else this.channels.removeAttribute('aria-activedescendant');
  }

  async load() {
    clearTimeout(this.epgTimer);
    const turn = ++this.generation;
    const ch = this.preview ? this.highlighted : this.channel;
    const apply = (entries, partial) => {
      if (!this.el.isConnected) return;
      // Expandir o vídeo enquanto outro canal está destacado não pode misturar
      // as duas grades. Uma resposta em trânsito pode completar só a do ar.
      if (this.channel === ch && this.highlighted !== ch) {
        this.onAir = guideWindow([...entries, ...this.onAir]);
        this.showProgram(nowPlaying(this.onAir), partial);
        return;
      }
      if (this.generation !== turn || this.highlighted !== ch) return;
      if (partial && this.rows.length > 1 && nowPlaying(this.rows)) return;
      this.paint(partial || !entries.length ? [...entries, ...this.rows] : entries, partial);
    };
    // A tela cheia também exibe os próximos programas. As duas superfícies
    // usam a mesma consulta/coalescência e o mesmo cache do guia.
    const entries = await this.provider.epg(ch.id, true, rows => apply(rows, true)).catch(() => []);
    apply(entries, false);
  }

  showProgram(active, loading = false) {
    this.program(this.channel, this.onAir, loading);
    this.now.textContent = active?.title || (loading ? 'Consultando programação…' : 'Sem programação agora');
    this.time.textContent = range(active, Date.now());
  }

  paint(entries, loading = false) {
    const now = Date.now();
    const rows = guideWindow(entries, now);
    this.rows = rows;
    const active = nowPlaying(rows, now);
    const playing = this.highlighted.id === this.channel.id;
    this.summary = active?.title || rows[0]?.title || (loading ? '' : 'Sem programação agora');
    if (playing) {
      this.onAir = rows;
      this.showProgram(active, loading);
    }
    const summary = this.track.querySelector(`#guide-${this.cursor} .guide-summary`);
    if (summary && this.summary) summary.textContent = this.summary;
    const signature = JSON.stringify([rows, active?.start, loading, calendar.format(now)]);
    if (this.signature === signature) return;
    this.signature = signature;
    const focus = this.schedule.contains(document.activeElement) ? document.activeElement.dataset.slot : null;
    const scroll = this.schedule.scrollTop;
    clear(this.schedule);
    if (!playing) this.schedule.appendChild(h('h3', { class: 'guide-station truncate' }, `Programação · ${this.highlighted.name}`));
    let day = '';
    let future = false;
    for (const entry of rows) {
      const nextDay = calendar.format(Math.max(entry.start || now, now));
      if (day !== nextDay) {
        day = nextDay;
        this.schedule.appendChild(h('h3', { class: 'guide-day' }, day));
      }
      const current = entry.start <= now || !entry.start;
      if (!current) future = true;
      const time = range(entry, now);
      this.schedule.appendChild(h('article', {
        class: `guide-program${current ? ' is-current' : ''}`, tabindex: '-1', 'data-slot': entry.start || 0,
      }, h('div', { class: 'guide-line' },
        time ? h('span', { class: 'guide-time' }, time) : null,
        h('h4', { class: 'guide-title' }, entry.title),
        current ? h('span', { class: 'badge' }, 'Agora') : null),
      entry.desc ? h('p', { class: 'guide-desc' }, entry.desc) : null));
    }
    let note;
    if (!future) note = loading ? 'Consultando programação…' : active
      ? 'O canal não informou os próximos programas.' : 'Programação indisponível no momento.';
    else if (!active || rows.some(e => !e.start || !e.end) || rows[rows.length - 1].end < now + EPG_WINDOW) {
      note = 'Programação parcial fornecida pelo canal.';
    }
    if (note) this.schedule.appendChild(h('p', { class: 'guide-note' }, note));
    this.schedule.scrollTop = scroll;
    if (focus != null) (this.schedule.querySelector(`[data-slot="${focus}"]`) || this.firstProgram()).focus({ preventScroll: true });
  }

  firstProgram() { return this.schedule.querySelector('.guide-program') || this.schedule; }

  focus(target) {
    target.focus({ preventScroll: true });
    if (target === this.channels) this.follow();
    if (target !== this.schedule && this.schedule.contains(target)) target.scrollIntoView({ block: 'nearest' });
  }

  key(key, reverse) {
    const active = document.activeElement;
    const schedule = this.schedule.contains(active);
    const category = active === this.categoryLabel;
    const up = key === 'ArrowUp' || key === 'ChannelUp';
    if (key === 'Tab') {
      const places = [this.brand, this.categoryLabel, this.channels, this.screen, this.firstProgram()];
      const i = schedule ? 4 : places.indexOf(active);
      return this.focus(places[(i + (reverse ? -1 : 1) + places.length) % places.length]);
    }
    if (['Info', 'i', 'I', 'ContextMenu'].includes(key)) return this.focus(schedule ? this.channels : this.firstProgram());
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const left = key === 'ArrowLeft';
      if (category) return this.shiftCategory(left ? -1 : 1);
      if (schedule || active === this.screen) return this.focus(left ? this.channels : this.firstProgram());
      return this.focus(left ? this.categoryLabel : this.screen);
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      if (category) return this.focus(up ? this.brand : this.channels);
      if (active === this.brand || (active === this.channels && up && this.cursor === 0)) return this.focus(this.categoryLabel);
      if (active === this.screen) return this.focus(up ? this.channels : this.firstProgram());
      if (schedule) {
        const rows = [...this.schedule.querySelectorAll('.guide-program')];
        const index = rows.indexOf(active) + (up ? -1 : 1);
        if (index < 0) return this.focus(this.screen);
        if (index >= rows.length) this.schedule.scrollTop = this.schedule.scrollHeight;
        else this.focus(rows[index]);
        return;
      }
    }
    if (up || key === 'ArrowDown' || key === 'ChannelDown') {
      const count = this.list.length;
      if (active !== this.channels) this.focus(this.channels);
      if (count > 1) this.browse(this.list, (this.cursor + (up ? -1 : 1) + count) % count);
    } else if (['Enter', ' ', 'MediaPlay', 'MediaPlayPause', 'f', 'F'].includes(key)) {
      if (active === this.brand) return this.back();
      if (category) return this.focus(this.channels);
      if (active === this.screen || key === 'f' || key === 'F') return this.expand();
      this.choose(this.cursor);
    }
  }

  destroy() {
    this.generation++;
    clearTimeout(this.epgTimer);
    clearInterval(this.interval);
    this.resize.disconnect();
    this.summaries?.disconnect();
  }
}
