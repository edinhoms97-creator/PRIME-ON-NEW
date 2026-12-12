import { h, icon, clamp, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { createMedia } from './media.js';
import { ChannelGuide } from './guide.js';
import { playerPhone } from './device.js';
import { available, control, focus, glyph, PhoneSlider, PlayerMenu, Timeline } from './player-controls.js';
import { LivePanel } from './player-epg.js';
import { aspectOptions, information, pickAspect, pickEpisode, pickQuality, pickSpeed, pickTracks, settings, speedLabel } from './player-options.js';

let player = null;
const errors = {
  network: 'O stream não respondeu. Verifique a conexão e, no navegador, as permissões de CORS.',
  timeout: 'O stream demorou demais para iniciar ou voltar a transmitir.',
  decode: 'Este aparelho não conseguiu decodificar o áudio ou o vídeo.',
  format: 'Formato não suportado ou stream indisponível. Confira a fonte e a conexão.',
  stream: 'A transmissão foi interrompida. Verifique a conexão com o provedor.',
};

class Player {
  constructor(opts) {
    this.live = opts.kind === 'live';
    this.preview = this.live;
    this.list = opts.list || [];
    this.categoryId = opts.categoryId;
    this.channelOptions = opts.channelOptions;
    this.index = this.list.findIndex(c => c.id === opts.item.id);
    this.episodes = opts.episodes;
    this.episodeOptions = opts.episodeOptions;
    this.previousFocus = document.activeElement;
    this.native = !!globalThis.PrimeNative?.mediaStart;
    this.full = this.native;
    this.phone = playerPhone();
    this.volume = this.rate = 1;
    this.muted = false;
    this.sequence = 0;
    this.mode = 'contain';
    this.liveMode = 'fill';
    this.render(opts);
    this.select(opts);
  }

  render({ demo }) {
    this.root = h('div', { class: 'player', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' });
    this.root.classList.toggle('is-phone', this.phone);
    this.frame = h('div', { class: 'player-frame' });
    this.caption = h('div', { class: 'player-caption' });
    this.notice = h('div', { class: 'player-notice', role: 'status' });
    this.spinner = h('div', { class: 'spinner player-loading hidden', 'aria-label': 'Carregando stream' });
    this.menu = new PlayerMenu(this.root, () => this.wake());
    this.title = h('span', { class: 'player-title truncate' });
    this.subtitle = h('span', { class: 'player-sub truncate' });
    this.resolution = h('span', { class: 'player-resolution' });
    this.number = h('b', { class: 'player-number' });
    if (this.live) this.panel = new LivePanel(this.subtitle, this.menu, () => this.wake());
    else this.timeline = new Timeline(t => this.seekTo(t), () => this.wake());
    this.tracks = control('Áudio e legendas', 'cc', () => this.openTracks(), 'tracks-button pill', 'Áudio e legendas');
    this.quality = control('Qualidade', 'gear', () => this.openQuality(), 'quality-button pill', 'Qualidade');
    this.top = h('header', { class: 'player-top' },
      h('div', { class: 'player-top-actions' }, control('Voltar', 'back', () => this.back(), 'pill player-back', 'Voltar')),
      h('strong', { class: 'player-brand' }, 'PRIME ON'),
      h('div', { class: 'player-info' }, this.live && this.number, this.title, this.subtitle),
      h('div', { class: 'player-meta' }, demo && h('small', {}, 'DEMO'), this.resolution,
        this.live && h('span', { class: 'player-live' }, 'AO VIVO', this.panel.clock),
        this.live && this.tracks,
        this.episodes && control('Informações', 'info', () => this.info(), 'circle'),
        !this.live && control('Configurações', 'gear', () => this.settings(), 'circle')));

    this.play = control('Pausar', 'pause', () => this.toggle(), 'round is-main');
    this.back10 = control('Voltar 10s', 'rewind', () => this.skip(-1), 'round', '-10s');
    this.forward10 = control('Avançar 10s', 'forward', () => this.skip(1), 'round', '+10s');
    this.center = h('div', { class: 'player-center' }, this.live ? this.play
      : h('div', { class: 'player-capsule' }, this.back10, this.play, this.forward10));
    const aspect = this.live || this.episodes ? 'Proporção' : 'Proporção da tela';
    this.aspect = control(aspect, 'ratio', () => this.openAspect(), 'pill aspect-button', aspect);
    this.speed = control('Velocidade', 'speed', () => this.openSpeed(), 'pill speed-button', 'Velocidade (1.0x)');
    this.next = control('Próximo episódio', 'skipFwd', () => this.episode(this.nextEpisode), 'pill next-episode', 'Próximo episódio');
    this.bottom = h('footer', { class: 'player-bottom' }, this.timeline?.el,
      h('div', { class: 'player-controls' },
        this.live && control('Lista de canais', 'list', () => this.back(), 'pill channel-button', 'Lista de canais'),
        this.episodes && control('Episódios', 'episodes', () => this.openEpisodes(), 'pill episodes-button', 'Episódios'),
        this.aspect, this.live ? this.panel.toggle : this.speed,
        !this.live && !this.episodes && [this.tracks, this.quality], this.episodes && this.next));
    if (this.phone) {
      const initial = globalThis.PrimeNative?.getBrightness?.() ?? 1;
      this.light = new PhoneSlider('brightness', 'Brilho', initial, v => this.setBrightness(v));
      this.vol = new PhoneSlider('vol', 'Volume', 1, v => this.setVolume(v), () => this.toggleMute());
    }
    this.hud = h('div', { class: 'player-hud' }, this.top, this.center, this.light?.el, this.vol?.el, this.panel?.el, this.bottom);
    this.errorText = h('p', { class: 'err-text' });
    this.retry = h('button', { class: 'btn btn-primary btn-sm', onClick: () => this.start() }, 'Tentar novamente');
    this.nextChannel = h('button', { class: 'btn btn-ghost btn-sm', onClick: () => this.zap(1) }, 'Próximo canal');
    this.errBox = h('div', { class: 'player-error hidden', role: 'alert' },
      h('div', { class: 'state' }, h('div', { class: 'state-ico', html: icon('wifiOff') }),
        h('h3', {}, 'Não foi possível reproduzir'), this.errorText,
        h('div', { class: 'row gap-sm' }, this.retry, this.live && this.nextChannel,
          this.episodes && h('button', { class: 'btn btn-ghost btn-sm', onClick: () => this.openEpisodes() }, 'Episódios'),
          h('button', { class: 'btn btn-ghost btn-sm', onClick: () => this.back() }, 'Voltar'))));
    this.layers = [this.caption, this.hud, this.notice, this.errBox];
    if (this.live) {
      this.guide = new ChannelGuide(this.frame, this.spinner, {
        select: (list, index, categoryId) => {
          this.list = list;
          this.index = index;
          this.categoryId = categoryId;
          if (list[index].id === this.opts.item.id) return this.expand();
          this.select(this.channelOptions(list[index]));
        },
        expand: () => this.expand(), back: () => this.close(),
        program: (ch, rows, loading) => this.panel.set(ch, rows, loading),
      });
      this.root.classList.add('is-live', 'is-preview');
      this.root.appendChild(this.guide.el);
      this.clockTimer = setInterval(() => {
        if (!this.preview && !this.root.classList.contains('is-idle')) this.panel.tick();
      }, 1000);
    } else this.root.append(this.frame, this.spinner, ...this.layers);
    document.getElementById('screen').setAttribute('inert', '');
    document.documentElement.classList.add('player-open');
    document.documentElement.classList.toggle('native-player', this.native && !demo);
    document.getElementById('overlays').appendChild(this.root);
    this.root.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.wake(); });
    this.root.addEventListener('click', () => this.wake());
    this.onKey = e => this.key(e);
    document.addEventListener('keydown', this.onKey, true);
  }

  select(opts) {
    if (this.closed || document.hidden) return this.close();
    this.persist();
    this.opts = opts;
    this.saved = false;
    this.current = opts.startAt || 0;
    this.duration = this.buffered = this.lastSave = 0;
    this.root.setAttribute('aria-label', `${this.preview ? 'Guia' : 'Reprodutor'} — ${opts.title}`);
    this.title.textContent = opts.title;
    this.subtitle.textContent = opts.subtitle || '';
    if (this.live) {
      this.number.textContent = String(opts.item.num).padStart(3, '0');
      this.nextChannel.hidden = this.list.length < 2;
      this.guide.setChannel(this.list, this.index, this.categoryId);
    } else if (this.episodes) {
      this.nextEpisode = this.episodes[this.episodes.findIndex(ep => ep.id === opts.item.id) + 1];
      this.next.hidden = !this.nextEpisode;
    }
    this.start();
  }

  expand() {
    if (!this.preview || this.closed) return;
    this.preview = false;
    this.root.classList.remove('is-preview');
    this.root.setAttribute('aria-label', `Reprodutor — ${this.opts.title}`);
    this.root.append(...this.layers);
    this.setAspect(this.liveMode);
    if (this.brightness != null) this.setBrightness(this.brightness);
    this.media?.sync?.();
    this.panel.tick(true);
    if (this.guide.highlighted !== this.guide.channel) this.guide.load();
    if (this.failed) this.retry.focus({ preventScroll: true });
    else {
      this.root.focus({ preventScroll: true });
      if (this.media && this.gestureBlocked) this.toggle();
      this.wake();
    }
  }

  back() {
    if (this.menu.type) return this.menu.close();
    if (!this.live || this.preview) return this.close();
    this.preview = true;
    this.setAspect('contain');
    this.resetBrightness();
    this.exitFullscreen();
    clearTimeout(this.idleTimer);
    this.root.classList.remove('is-idle');
    this.root.classList.add('is-preview');
    this.root.setAttribute('aria-label', `Guia — ${this.opts.title}`);
    this.layers.forEach(node => node.remove());
    this.guide.focus(this.guide.channels);
    this.guide.updateClock();
    this.media?.sync?.();
    this.guide.load();
  }

  start(alternate = false) {
    this.release();
    const sequence = this.sequence;
    this.alternate = alternate;
    this.failed = this.ended = this.gestureBlocked = false;
    this.hud.classList.remove('hidden');
    this.errBox.classList.add('hidden');
    this.notice.textContent = '';
    if (this.live) this.guide.status.textContent = '';
    else this.timeline.dragging = false;
    if (!this.preview) this.root.focus({ preventScroll: true });
    this.setPlaying(true);
    this.paintTime();
    this.waiting(true);
    const url = alternate ? this.opts.alternateUrl : this.opts.url;
    if (!url && !this.opts.demo) return this.fail('stream');
    try {
      this.media = createMedia(this.frame, {
        ...this.opts, url, startAt: this.current, volume: this.volume, muted: this.muted, aspect: this.mode, rate: this.rate,
      }, event => {
        if (sequence === this.sequence && !this.closed) this.onMedia(event);
      });
      this.speed.hidden = !this.media.canSpeed;
      this.updateFeatures({});
      this.media.start();
    } catch { this.fail('stream'); }
  }

  onMedia({ type, position, duration, buffered, code, data }) {
    if (type === 'error') return this.fail(code);
    if (type === 'features') return this.updateFeatures(data);
    if (type === 'caption') return this.setCaption(data);
    if (type === 'unavailable') {
      return this.showNotice(code === 'rate' ? 'Velocidade indisponível neste aparelho.'
        : code === 'quality' ? 'Qualidade indisponível. Retornando ao automático.' : 'Faixa indisponível para este stream.');
    }
    if (type === 'waiting') {
      if (this.playing || code === 'quality') this.waiting(true);
      if (code === 'quality') this.setCaption();
      return;
    }
    if (!this.live) {
      if (Number.isFinite(duration) && duration > 0) this.duration = duration;
      if (Number.isFinite(position) && position >= 0) this.current = position;
      if (Number.isFinite(buffered)) this.buffered = buffered;
      this.paintTime();
    }
    if (type === 'playing') {
      this.waiting(false);
      this.setPlaying(true);
      if (!this.saved) {
        this.saved = true;
        store.addHistory(this.opts.history);
      }
    } else if (type === 'paused' || type === 'ended') {
      if (type === 'ended' && this.live) return this.fail('stream');
      this.ended = type === 'ended';
      this.waiting(false);
      this.setPlaying(false);
      this.persist();
      this.gestureBlocked = code === 'gesture';
      if (this.gestureBlocked) this.showNotice('Toque em reproduzir para começar.');
    } else if (Date.now() - this.lastSave > 10000) this.persist();
  }

  updateFeatures(data) {
    this.features = data;
    this.resolution.textContent = data.height > 0 ? `${data.height}p` : '';
    this.tracks.hidden = !(data.audio?.length > 1 || data.subtitles?.length);
    this.quality.hidden = !(data.levels?.length > 1);
    if (data.rate > 0) this.setRate(data.rate);
  }

  setCaption(cue) {
    this.cue = cue?.text ? cue : null;
    this.caption.textContent = this.cue ? cue.text : '';
    this.paintCaption();
  }

  paintCaption() {
    if (!this.cue?.end || this.live) return;
    this.caption.textContent = this.current >= this.cue.start && this.current < this.cue.end ? this.cue.text : '';
  }

  persist() {
    if (!this.live && this.saved && this.duration > 0) {
      store.setProgress(this.opts.key, this.current, this.duration);
      this.lastSave = Date.now();
    }
  }

  waiting(on) {
    this.spinner.classList.toggle('hidden', !on);
    this.root.classList.toggle('is-loading', on);
    if (!on) { clearTimeout(this.watchdog); this.watchdog = null; }
    else if (!this.watchdog) this.watchdog = setTimeout(() => this.fail('timeout'), 20000);
  }

  fail(code) {
    if (this.closed || this.failed) return;
    if (this.live && !this.alternate && this.opts.alternateUrl) return this.start(true);
    this.persist();
    this.failed = true;
    this.release();
    this.setPlaying(false);
    this.hud.classList.add('hidden');
    this.errBox.classList.remove('hidden');
    this.errorText.textContent = errors[code] || errors.stream;
    if (this.live) this.guide.status.textContent = 'Transmissão indisponível.';
    if (!this.preview) this.retry.focus({ preventScroll: true });
  }

  release() {
    this.sequence++;
    this.menu.close(false);
    this.waiting(false);
    this.media?.destroy();
    this.media = null;
    this.setCaption();
    clear(this.frame);
  }

  setPlaying(on) {
    this.playing = on;
    if (on) this.gestureBlocked = false;
    const label = on ? 'Pausar' : 'Reproduzir';
    this.play.innerHTML = glyph(on ? 'pause' : 'play');
    if (!this.live) this.play.appendChild(h('span', { class: 'plabel' }, label));
    this.play.title = label;
    this.play.setAttribute('aria-label', label);
    this.wake();
  }

  toggle() {
    if (this.failed) return this.start();
    if (this.ended) this.seekTo(0);
    this.setPlaying(!this.playing);
    this.waiting(this.playing);
    this.media.play(this.playing);
  }

  skip(direction) {
    if (this.live) this.zap(direction);
    else this.seekTo(this.current + direction * 10);
  }

  seekTo(seconds) {
    if (this.live || !this.duration || !this.media) return;
    this.current = clamp(seconds, 0, this.duration);
    this.ended = false;
    this.setCaption();
    this.media.seek(this.current);
    this.paintTime();
    this.persist();
    this.wake();
  }

  paintTime() {
    if (this.live) return;
    this.timeline.update(this.current, this.duration, this.buffered);
    this.back10.disabled = this.forward10.disabled = !this.duration;
    this.paintCaption();
  }

  setVolume(level, muted = level === 0) {
    if (!this.phone) return;
    this.volume = clamp(level, 0, 1);
    this.muted = muted || !this.volume;
    this.vol.paint(this.muted ? 0 : this.volume);
    this.media?.volume?.(this.volume, this.muted);
    this.wake();
  }

  toggleMute() { this.setVolume(this.volume || 1, !this.muted); }

  setBrightness(level) {
    if (!this.phone) return;
    this.brightness = clamp(level, 0, 1);
    this.light.paint(this.brightness);
    if (globalThis.PrimeNative?.setBrightness) globalThis.PrimeNative.setBrightness(this.brightness);
    else this.frame.style.setProperty('--player-dim', (1 - this.brightness) * .85);
    this.wake();
  }

  resetBrightness() {
    if (this.brightness == null) return;
    globalThis.PrimeNative?.setBrightness?.(-1);
    this.frame.style.removeProperty('--player-dim');
  }

  setAspect(mode) {
    this.mode = mode;
    this.media?.aspect?.(mode);
    if (this.live) {
      if (!this.preview) this.liveMode = mode;
      globalThis.PrimeNative?.setLiveFill?.(mode === 'fill');
    }
    this.root.dataset.aspect = mode;
    this.root.classList.toggle('is-fill', mode === 'fill');
    this.root.classList.toggle('is-cover', mode === 'cover');
  }

  setRate(rate) {
    this.rate = rate;
    this.speed.querySelector('.plabel').textContent = `Velocidade (${speedLabel(rate)})`;
  }

  openAspect() { pickAspect(this.menu, this.live, this.mode, mode => this.setAspect(mode)); }
  openSpeed() {
    pickSpeed(this.menu, this.rate, n => { this.setRate(n); this.media.speed(n); });
  }
  openTracks() { pickTracks(this.menu, this.features, (kind, id) => this.media.select(kind, id)); }
  openQuality() { pickQuality(this.menu, this.features, id => this.media.select('quality', id)); }
  openEpisodes() {
    this.persist();
    pickEpisode(this.menu, this.episodes, this.opts.item, ep => this.episode(ep));
  }
  info() { information(this.menu, this.opts, this.duration, this.features); }
  settings() {
    const fullscreen = this.native ? this.full : document.fullscreenElement === this.root;
    const canExpand = this.native ? globalThis.PrimeNative.setFullscreen : document.fullscreenEnabled;
    settings(this.menu, [
      ['Informações', () => this.info()],
      !this.tracks.hidden && ['Áudio e legendas', () => this.openTracks()],
      !this.quality.hidden && ['Qualidade', () => this.openQuality()],
      ['Proporção da tela', () => this.openAspect()],
      !this.speed.hidden && ['Velocidade', () => this.openSpeed()],
      canExpand && [fullscreen ? 'Sair da tela cheia' : 'Tela cheia', () => this.fullscreen()],
    ]);
  }

  episode(ep) {
    if (!ep) return;
    if (ep.id === this.opts.item.id) {
      if (this.ended || this.failed) this.toggle();
      return;
    }
    this.select(this.episodeOptions(ep));
  }

  async fullscreen() {
    try {
      if (this.native) {
        this.full = !this.full;
        globalThis.PrimeNative.setFullscreen(this.full);
      } else if (document.fullscreenElement) await document.exitFullscreen();
      else await this.root.requestFullscreen();
    } catch { this.showNotice('Tela cheia indisponível neste dispositivo.'); }
  }

  zap(delta) {
    const length = this.list.length;
    if (length < 2) return;
    this.index = (this.index + delta + length) % length;
    this.select(this.channelOptions(this.list[this.index]));
  }

  showNotice(message) {
    this.notice.textContent = message;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { this.notice.textContent = ''; }, 2000);
  }

  wake() {
    if (this.closed || this.preview) return;
    if (this.root.classList.contains('is-idle')) this.panel?.tick();
    this.root.classList.remove('is-idle');
    clearTimeout(this.idleTimer);
    if (!this.playing || this.menu.type) return;
    this.idleTimer = setTimeout(() => {
      if (!this.playing || this.menu.type || this.timeline?.dragging) return;
      this.root.focus({ preventScroll: true });
      this.root.classList.add('is-idle');
    }, 3200);
  }

  move(k, active) {
    const horizontal = k === 'ArrowLeft' || k === 'ArrowRight';
    const up = k === 'ArrowUp';
    const step = up || k === 'ArrowLeft' ? -1 : 1;
    const row = (parent, wrap = false) => {
      const items = available(parent);
      const index = items.indexOf(active) + step;
      focus(items[wrap ? (index + items.length) % items.length : index]);
    };
    if (this.failed) return row(this.errBox, true);
    if (this.panel?.move(k, this.play)) return;
    if (active.closest('.player-level')) {
      if (horizontal) return focus(this.play);
      const slider = active === this.light.input ? this.light : this.vol;
      focus(slider.input);
      return slider.step(-step);
    }
    const schedule = this.live && !this.panel.el.hidden && this.panel.first();
    if (this.top.contains(active)) return horizontal ? row(this.top, true) : focus(this.play);
    if (active === this.timeline?.input) {
      if (horizontal) return this.skip(step);
      return focus(up ? this.play : available(this.bottom).find(n => n.tagName === 'BUTTON'));
    }
    if (this.bottom.contains(active)) {
      if (horizontal) return row(this.bottom.querySelector('.player-controls'), true);
      if (active === this.panel?.toggle && schedule && up) return focus(schedule);
      return focus(!this.live && !this.timeline.input.disabled && up ? this.timeline.input : this.play);
    }
    if (horizontal) {
      if (!this.live && active === this.root) return this.skip(step);
      if (this.live && step === 1 && schedule) return focus(schedule);
      if (this.phone && (this.live || active === (step < 0 ? this.back10 : this.forward10))) {
        return focus((step < 0 ? this.light : this.vol).input);
      }
      if (this.live) return focus(available(this.bottom)[0]);
      return row(this.center, true);
    }
    if (up) return focus(available(this.top)[0]);
    focus(schedule || available(this.bottom)[0]);
  }

  key(e) {
    const k = e.key || ({ 23: 'Enter', 13: 'Enter' })[e.keyCode] || '';
    e.stopPropagation(); // não acionar a grade que está atrás do player
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat && ['Enter', ' ', 'MediaPlayPause'].includes(k)) return;
    if (k === 'MediaStop') return this.close();
    if (['Escape', 'Backspace', 'GoBack', 'BrowserBack'].includes(k) || [4, 461, 10009].includes(e.keyCode)) return this.back();
    if (this.preview) return this.guide.key(k, e.shiftKey);
    this.wake();
    if (k === 'MediaPlayPause' || (k === 'MediaPlay' && !this.playing) || (k === 'MediaPause' && this.playing)) return this.toggle();
    if (this.menu.type) return this.menu.key(k, e.shiftKey);
    const active = document.activeElement;
    if (k === 'Tab' || k === 'ContextMenu') {
      const items = available(this.failed ? this.errBox : this.hud).filter(n => !n.matches('.epg-program') || n === this.panel.first());
      return focus(items[(items.indexOf(active) + (e.shiftKey ? -1 : 1) + items.length) % items.length]);
    }
    if (k === 'Enter' && active.tagName === 'BUTTON' && this.root.contains(active)) return active.click();
    if (k.startsWith('Arrow')) return this.move(k, active);
    if (k === ' ' || k === 'Enter' || k.toLowerCase() === 'k') return this.toggle();
    if (this.live && ['ChannelUp', 'ChannelDown', 'PageUp', 'PageDown'].includes(k)) return this.zap(k.endsWith('Up') ? -1 : 1);
    if (this.failed) return;
    if (k === 'MediaTrackPrevious' || k === 'MediaRewind') return this.skip(-1);
    if (k === 'MediaTrackNext' && this.episodes) return this.episode(this.nextEpisode);
    if (k === 'MediaTrackNext' || k === 'MediaFastForward') return this.skip(1);
    if (k === 'Info' || k.toLowerCase() === 'i') {
      if (!this.live) return this.info();
      if (this.panel.el.contains(active)) return focus(this.play);
      this.panel.show(true);
      return focus(this.panel.first() || this.panel.toggle);
    }
    if (k.toLowerCase() === 'a') {
      this.setAspect(this.mode === 'contain' ? (this.live ? 'fill' : 'cover') : 'contain');
      this.showNotice(aspectOptions(this.live).find(([mode]) => mode === this.mode)[1]);
    }
    if (k.toLowerCase() === 'm' && this.phone) this.toggleMute();
    if (k.toLowerCase() === 'f') this.fullscreen();
  }

  exitFullscreen() {
    if (document.fullscreenElement === this.root) document.exitFullscreen().catch(() => {});
    if (this.native && !this.full) {
      globalThis.PrimeNative.setFullscreen(true);
      this.full = true;
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.persist();
    this.release();
    clearTimeout(this.idleTimer);
    clearTimeout(this.noticeTimer);
    clearInterval(this.clockTimer);
    this.guide?.destroy();
    this.panel?.destroy();
    this.resetBrightness();
    if (this.live && this.mode === 'fill') globalThis.PrimeNative?.setLiveFill?.(false);
    document.removeEventListener('keydown', this.onKey, true);
    this.exitFullscreen();
    document.documentElement.classList.remove('native-player', 'player-open');
    this.root.remove();
    document.getElementById('screen').removeAttribute('inert');
    player = null;
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
    store.emit('player:closed');
  }
}

export function openPlayer(opts) {
  closePlayer();
  if (document.hidden) return;
  player = new Player(opts);
}

export function backPlayer() { player?.back(); }
export function closePlayer() { player?.close(); }
export const isPlayerOpen = () => !!player;

window.primeSuspend = closePlayer;
window.addEventListener('pagehide', closePlayer);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && player?.preview) closePlayer();
  else if (document.hidden && player?.playing) player.toggle();
});
