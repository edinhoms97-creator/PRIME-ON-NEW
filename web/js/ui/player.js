import { h, icon, clamp, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { createMedia } from './media.js';
import { ChannelGuide } from './guide.js';

let player = null;
const errors = {
  network: 'O stream não respondeu. Verifique a conexão e, no navegador, as permissões de CORS.',
  timeout: 'O stream demorou demais para iniciar ou voltar a transmitir.',
  decode: 'Este aparelho não conseguiu decodificar o áudio ou o vídeo.',
  format: 'Formato não suportado ou stream indisponível. Confira a fonte e a conexão.',
  stream: 'A transmissão foi interrompida. Verifique a conexão com o provedor.',
};

function fmt(value) {
  const seconds = Math.max(0, Math.floor(value || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}:` : ''}${String(minutes).padStart(hours ? 2 : 1, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function control(title, image, action, cls = '') {
  return h('button', { class: `pbtn ${cls}`, title, 'aria-label': title, onClick: action, html: icon(image) });
}

class Player {
  constructor(opts) {
    this.live = opts.kind === 'live';
    this.preview = this.live;
    this.list = opts.list || [];
    this.channelOptions = opts.channelOptions;
    this.index = this.list.findIndex(c => c.id === opts.item.id);
    this.previousFocus = document.activeElement;
    this.native = !!globalThis.PrimeNative?.mediaStart;
    this.full = this.native;
    this.volume = 1;
    this.muted = false;
    this.sequence = 0;
    this.render(opts);
    // O guia sempre é proporcional. Guardar a opção da tela cheia durante
    // o zapping e a ida e volta à prévia, sem reiniciar o transporte.
    this.liveFill = true;
    this.setAspect(false);
    this.select(opts);
  }

  render({ demo, categoryId }) {
    this.root = h('div', { class: 'player', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' });
    this.frame = h('div', { class: 'player-frame' });
    this.title = h('div', { class: 'player-title truncate' });
    this.subtitle = h('div', { class: 'player-sub' });
    this.notice = h('div', { class: 'player-notice', role: 'status' });
    this.zapList = h('div', { class: 'zap-list', 'aria-hidden': 'true' });
    this.spinner = h('div', { class: 'spinner player-loading hidden', 'aria-label': 'Carregando stream' });
    this.btnPlay = control('Reproduzir ou pausar', 'pause', () => this.toggle(), 'is-main');
    this.btnMute = control('Mudo (M)', 'volume', () => this.toggleMute());
    this.btnAspect = control('Alternar aspecto (A)', 'aspect', () => this.aspect());
    this.btnFull = control('Tela cheia (F)', this.full ? 'exitFull' : 'full', () => this.fullscreen());
    this.vol = h('input', {
      type: 'range', min: '0', max: '1', step: '0.05', value: '1', 'aria-label': 'Volume',
      onInput: e => this.setVolume(Number(e.target.value)),
    });
    this.timeNow = h('span');
    this.timeTotal = h('span');
    this.timeNowFoot = h('span');
    this.timeTotalFoot = h('span');
    this.fill = h('i', { class: 'seek-fill' });
    this.buffer = h('i', { class: 'seek-buffer' });
    this.knob = h('i', { class: 'seek-knob' });
    this.seek = h('input', {
      class: 'seek-input', type: 'range', min: '0', max: '0', step: '0.1', value: '0', 'aria-label': 'Progresso',
      onInput: e => { this.scrubbing = true; this.paintTime(Number(e.target.value)); },
      onChange: e => { this.scrubbing = false; this.seekTo(Number(e.target.value)); },
      onPointercancel: () => { this.scrubbing = false; this.paintTime(); },
    });
    const top = h('div', { class: 'player-top' },
      h('div', { class: 'player-info' },
        h('div', { class: 'player-kicker' },
          this.live ? h('span', { class: 'badge badge-live' }, h('i', { class: 'pulse' }), 'AO VIVO') : null,
          demo ? h('span', { class: 'badge' }, 'DEMO') : null),
        this.title, this.subtitle),
      h('div', { class: 'player-top-actions' }, control('Fechar (Esc)', 'close', () => this.back())));
    this.channelButton = this.live ? h('button', {
      class: 'pbtn channel-button', title: 'Trocar canal (↑ ↓)', onClick: () => this.zap(1),
    }, h('span', { class: 'lbl' }, 'CANAL ▾')) : null;
    const controls = h('div', { class: 'player-controls' },
      control(this.live ? 'Canal anterior' : 'Voltar 10s', 'skipBack', () => this.skip(-1)),
      this.btnPlay,
      control(this.live ? 'Próximo canal' : 'Avançar 10s', 'skipFwd', () => this.skip(1)),
      this.live ? null : h('span', { class: 'player-times' }, this.timeNow, ' / ', this.timeTotal),
      h('div', { class: 'spacer' }),
      this.channelButton,
      h('div', { class: 'vol' }, this.btnMute, this.vol), this.btnAspect, this.btnFull);
    const bottom = h('div', { class: 'player-bottom' },
      this.live ? null : h('div', { class: 'seek' }, this.buffer, this.fill, this.knob, this.seek),
      this.live ? null : h('div', { class: 'seek-times' }, this.timeNowFoot, this.timeTotalFoot), controls);
    this.hud = h('div', { class: 'player-hud' }, top, bottom);
    this.errorText = h('p', { class: 'err-text' });
    this.retry = h('button', { class: 'btn btn-primary btn-sm', onClick: () => this.start() }, 'Tentar novamente');
    this.nextButton = this.live ? h('button', { class: 'btn btn-ghost btn-sm', onClick: () => this.zap(1) }, 'Próximo canal') : null;
    this.errBox = h('div', { class: 'player-error hidden', role: 'alert' },
      h('div', { class: 'state' },
        h('div', { class: 'state-ico', html: icon('wifiOff') }),
        h('h3', {}, 'Não foi possível reproduzir'), this.errorText,
        h('div', { class: 'row gap-sm' }, this.retry,
          this.nextButton,
          h('button', { class: 'btn btn-ghost btn-sm', onClick: () => this.back() }, 'Voltar'))));
    this.controls = [this.hud, this.zapList, this.notice, this.errBox];
    if (this.live) {
      this.guide = new ChannelGuide(this.frame, this.spinner, {
        categoryId,
        select: (list, index, delayed) => {
          this.list = list;
          this.index = index;
          this.select(this.channelOptions(list[index]), delayed);
        },
        expand: () => this.expand(), back: () => this.close(),
        program: entry => { this.subtitle.textContent = entry?.title ? `Agora: ${entry.title}` : 'Programação ao vivo'; },
      });
      this.root.classList.add('is-live', 'is-preview');
      this.root.appendChild(this.guide.el);
    } else this.root.append(this.frame, this.spinner, ...this.controls);
    document.getElementById('screen').setAttribute('inert', '');
    document.documentElement.classList.add('player-open');
    document.documentElement.classList.toggle('native-player', this.native && !demo);
    document.getElementById('overlays').appendChild(this.root);
    this.root.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.wake(); });
    // O toque no vídeo só revela os controles, mesmo se já estiverem visíveis.
    this.root.addEventListener('click', () => this.wake());
    this.onKey = e => this.key(e);
    this.onFullscreen = () => {
      this.full = document.fullscreenElement === this.root;
      this.btnFull.innerHTML = icon(this.full ? 'exitFull' : 'full');
    };
    document.addEventListener('keydown', this.onKey, true);
    document.addEventListener('fullscreenchange', this.onFullscreen);
  }

  select(opts, delayed = false) {
    this.opts = opts;
    this.saved = false;
    this.current = opts.startAt || 0;
    this.duration = this.buffered = 0;
    this.lastSave = 0;
    this.root.setAttribute('aria-label', `${this.preview ? 'Guia' : 'Reprodutor'} — ${opts.title}`);
    this.title.textContent = opts.title;
    this.subtitle.textContent = opts.subtitle || '';
    if (this.live) {
      this.channelButton.classList.toggle('hidden', this.list.length < 2);
      this.nextButton.classList.toggle('hidden', this.list.length < 2);
      this.guide.setChannel(this.list, this.index);
    }
    clearTimeout(this.channelTimer);
    const launch = () => {
      this.channelTimer = null;
      if (this.closed || document.hidden) return this.close();
      this.guide?.load();
      this.start();
    };
    if (delayed) {
      // Não abrir uma conexão para cada linha ao segurar a seta no controle.
      this.release();
      this.failed = this.playing = false;
      this.errBox.classList.add('hidden');
      this.hud.classList.remove('hidden');
      this.waiting(true);
      this.channelTimer = setTimeout(launch, 260);
    } else launch();
  }

  expand() {
    if (!this.preview || this.closed) return;
    this.preview = false;
    this.root.classList.remove('is-preview');
    this.root.setAttribute('aria-label', `Reprodutor — ${this.opts.title}`);
    this.root.append(...this.controls);
    this.setAspect(this.liveFill);
    this.media?.sync?.();
    if (this.failed) this.retry.focus({ preventScroll: true });
    else {
      this.root.focus({ preventScroll: true });
      if (this.media && !this.playing) this.toggle();
      this.wake();
    }
  }

  back() {
    if (!this.live || this.preview) return this.close();
    this.preview = true;
    this.setAspect(false);
    this.exitFullscreen();
    clearTimeout(this.idleTimer);
    clearTimeout(this.zapTimer);
    this.root.classList.remove('is-idle', 'is-zapping');
    this.root.classList.add('is-preview');
    this.root.setAttribute('aria-label', `Guia — ${this.opts.title}`);
    this.controls.forEach(node => node.remove());
    this.guide.focus(this.guide.channels);
    this.guide.updateClock();
    this.media?.sync?.();
    if (!this.channelTimer) this.guide.load();
    if (this.media && !this.playing) this.toggle();
  }

  start(alternate = false) {
    this.release();
    const sequence = this.sequence;
    this.alternate = alternate;
    this.failed = this.ended = this.scrubbing = false;
    this.hud.classList.remove('hidden');
    this.errBox.classList.add('hidden');
    if (this.live) this.guide.status.textContent = '';
    if (!this.preview) this.root.focus({ preventScroll: true });
    this.setPlaying(true);
    this.paintTime();
    this.waiting(true);
    const url = alternate ? this.opts.alternateUrl : this.opts.url;
    if (!url && !this.opts.demo) return this.fail('stream');
    try {
      // Prévia e tela cheia compartilham o áudio, inclusive o mudo escolhido pelo usuário.
      this.media = createMedia(this.frame, {
        ...this.opts, url, startAt: this.current, volume: this.volume, muted: this.muted, cover: this.cover,
      }, event => {
        if (sequence === this.sequence && !this.closed) this.onMedia(event);
      });
      this.media.start();
    } catch { this.fail('stream'); }
  }

  onMedia({ type, position, duration, buffered, code }) {
    if (type === 'error') return this.fail(code);
    if (type === 'waiting') { if (this.playing) this.waiting(true); return; }
    if (!this.live) {
      if (Number.isFinite(duration) && duration > 0) this.duration = duration;
      if (Number.isFinite(position) && position >= 0 && !this.scrubbing) this.current = position;
      if (Number.isFinite(buffered)) this.buffered = buffered;
      if (!this.scrubbing) this.paintTime();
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
      if (code === 'gesture') this.showNotice('Toque em reproduzir para começar.');
    } else if (Date.now() - this.lastSave > 10000) this.persist();
  }

  persist() {
    if (!this.live && this.saved && this.duration > 0) {
      store.setProgress(this.opts.key, this.current, this.duration);
      this.lastSave = Date.now();
    }
  }

  waiting(on) {
    this.spinner.classList.toggle('hidden', !on);
    if (!on) { clearTimeout(this.watchdog); this.watchdog = null; }
    else if (!this.watchdog) this.watchdog = setTimeout(() => this.fail('timeout'), 20000);
  }

  fail(code) {
    if (this.closed || this.failed) return;
    // No máximo uma alternativa (HLS ↔ TS). Não repetir credenciais em loop.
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
    this.waiting(false);
    this.media?.destroy();
    this.media = null;
    clear(this.frame);
  }

  setPlaying(on) {
    this.playing = on;
    this.btnPlay.innerHTML = icon(on ? 'pause' : 'play');
    this.btnPlay.setAttribute('aria-label', on ? 'Pausar' : 'Reproduzir');
    this.wake();
  }

  toggle() {
    if (this.channelTimer) return;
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
    this.media.seek(this.current);
    this.paintTime();
    this.persist();
    this.wake();
  }

  paintTime(seconds = this.current) {
    if (this.live) return;
    const percent = s => `${this.duration ? clamp(s / this.duration, 0, 1) * 100 : 0}%`;
    this.fill.style.width = this.knob.style.left = percent(seconds);
    this.buffer.style.width = percent(this.buffered);
    this.timeNow.textContent = this.timeNowFoot.textContent = fmt(seconds);
    this.timeTotal.textContent = this.timeTotalFoot.textContent = this.duration ? fmt(this.duration) : '–:––';
    this.seek.max = this.duration;
    this.seek.disabled = !this.duration;
    if (!this.scrubbing) this.seek.value = seconds;
    this.seek.setAttribute('aria-valuetext', `${fmt(seconds)} de ${fmt(this.duration)}`);
  }

  setVolume(level, muted = level === 0) {
    this.volume = clamp(level, 0, 1);
    this.muted = muted || this.volume === 0;
    this.vol.value = this.muted ? 0 : this.volume;
    this.media?.volume?.(this.volume, this.muted);
    this.btnMute.setAttribute('aria-pressed', String(this.muted));
    this.btnMute.innerHTML = icon(this.muted ? 'mute' : 'volume');
    this.wake();
  }

  toggleMute() { this.setVolume(this.volume || 1, !this.muted); }

  setAspect(cover) {
    this.cover = cover;
    this.media?.aspect?.(cover);
    if (this.live) {
      if (!this.preview) this.liveFill = cover;
      globalThis.PrimeNative?.setLiveFill?.(cover);
    }
    this.root.classList.toggle(this.live ? 'is-fill' : 'is-cover', cover);
    this.btnAspect.setAttribute('aria-pressed', String(cover));
  }

  aspect() {
    this.setAspect(!this.cover);
    const fill = this.live ? 'Preencher tela (sem corte)' : 'Preencher tela (com corte)';
    const fit = this.live ? 'Proporção original (sem corte)' : 'Ajustar à tela (sem corte)';
    this.showNotice(this.cover ? fill : fit);
  }

  async fullscreen() {
    try {
      if (this.native) {
        this.full = !this.full;
        globalThis.PrimeNative.setFullscreen(this.full);
        this.btnFull.innerHTML = icon(this.full ? 'exitFull' : 'full');
      } else if (document.fullscreenElement) await document.exitFullscreen();
      else await this.root.requestFullscreen();
    } catch { this.showNotice('Tela cheia indisponível neste dispositivo.'); }
  }

  zap(delta) {
    const length = this.list.length;
    if (length < 2) return;
    this.index = (this.index + delta + length) % length;
    this.select(this.channelOptions(this.list[this.index]));
    clear(this.zapList);
    const first = Math.max(0, Math.min(this.index - 2, length - 6));
    this.list.slice(first, first + 6).forEach((ch, i) => {
      this.zapList.appendChild(h('div', { class: `zap-item ${this.index === first + i ? 'is-active' : ''}` },
        h('b', {}, String(ch.num).padStart(3, '0')), h('span', { class: 'truncate' }, ch.name)));
    });
    this.root.classList.add('is-zapping');
    clearTimeout(this.zapTimer);
    this.zapTimer = setTimeout(() => this.root.classList.remove('is-zapping'), 1800);
  }

  showNotice(message) {
    this.notice.textContent = message;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { this.notice.textContent = ''; }, 1800);
  }

  wake() {
    if (this.closed || this.preview) return;
    this.root.classList.remove('is-idle');
    clearTimeout(this.idleTimer);
    if (this.playing) this.idleTimer = setTimeout(() => {
      if (!this.playing || this.scrubbing) return;
      this.root.focus({ preventScroll: true });
      this.root.classList.add('is-idle');
    }, 3200);
  }

  moveFocus(step) {
    const scope = this.failed ? this.errBox : this.hud;
    const list = [...scope.querySelectorAll('button,input:not(:disabled)')].filter(n => n.offsetWidth);
    const i = list.indexOf(document.activeElement);
    list[(i + step + list.length) % list.length]?.focus({ preventScroll: true });
  }

  key(e) {
    const k = e.key;
    e.stopPropagation(); // não acionar a grade que está atrás do player
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (k === 'MediaStop') return this.close();
    if (['Escape', 'Backspace', 'GoBack', 'BrowserBack'].includes(k)) return this.back();
    if (this.preview) return this.guide.key(k, e.shiftKey);
    this.wake();
    const active = document.activeElement;
    if (k === 'Tab' || k === 'ContextMenu') return this.moveFocus(e.shiftKey ? -1 : 1);
    if (k === 'Enter' && active?.tagName === 'BUTTON' && this.root.contains(active)) return active.click();
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const step = k === 'ArrowRight' ? 1 : -1;
      if (active === this.vol) return this.setVolume(this.volume + step * .05);
      if (this.failed) return this.moveFocus(step);
      return this.skip(step);
    }
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ChannelUp' || k === 'ChannelDown') {
      const step = k.endsWith('Up') ? -1 : 1;
      if (this.live) return this.zap(step);
      return this.moveFocus(step);
    }
    if (k === ' ' || k === 'Enter' || k.toLowerCase() === 'k' || k === 'MediaPlayPause') return this.toggle();
    if (this.failed) return;
    if ((k === 'MediaPlay' && !this.playing) || (k === 'MediaPause' && this.playing)) return this.toggle();
    if (k === 'MediaTrackPrevious' || k === 'MediaRewind') this.skip(-1);
    if (k === 'MediaTrackNext' || k === 'MediaFastForward') this.skip(1);
    if (k.toLowerCase() === 'a') this.aspect();
    if (k.toLowerCase() === 'm') this.toggleMute();
    if (k.toLowerCase() === 'f') this.fullscreen();
  }

  exitFullscreen() {
    if (document.fullscreenElement === this.root) document.exitFullscreen().catch(() => {});
    if (this.native && !this.full) {
      globalThis.PrimeNative.setFullscreen(true);
      this.full = true;
      this.btnFull.innerHTML = icon('exitFull');
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.persist();
    this.release();
    clearTimeout(this.idleTimer);
    clearTimeout(this.zapTimer);
    clearTimeout(this.noticeTimer);
    clearTimeout(this.channelTimer);
    this.guide?.destroy();
    if (this.live && this.cover) globalThis.PrimeNative?.setLiveFill?.(false);
    document.removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('fullscreenchange', this.onFullscreen);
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
