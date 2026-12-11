import { h, icon, clamp } from '../core/dom.js';
import { store } from '../core/store.js';
import { toast } from './toast.js';

/**
 * player.js — player 16:9.
 *
 * Reproduz streams reais (HLS/mp4) quando existe URL e, no modo demonstração,
 * um "sinal" simulado com a mesma interface de controle — assim play/pause,
 * progresso, zapping e tela cheia podem ser testados sem credenciais.
 */

let player = null;   // instância única
let hlsLib = null;

function fmt(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

function parseDuration(text = '') {
  const m = String(text).match(/(\d+)\s*h\s*(\d+)?/i);
  if (m) return (Number(m[1]) * 60 + Number(m[2] || 0)) * 60;
  const mm = String(text).match(/(\d+)\s*min/i);
  if (mm) return Number(mm[1]) * 60;
  return 0;
}

async function ensureHls() {
  if (hlsLib) return hlsLib;
  if (window.Hls) { hlsLib = window.Hls; return hlsLib; }
  await new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = './vendor/hls.light.min.js';
    s.onload = resolve; s.onerror = resolve;
    document.head.appendChild(s);
  });
  hlsLib = window.Hls || null;
  return hlsLib;
}

class Player {
  constructor(opts) {
    this.opts = opts;
    this.kind = opts.kind;
    this.item = opts.item;
    this.list = opts.list || [];
    this.demo = !opts.url;
    this.isLive = this.kind === 'live';
    this.playing = true;
    this.muted = false;
    this.duration = this.isLive ? 0 : (parseDuration(opts.duration) || 3600);
    this.current = opts.startAt || 0;
    this.idleTimer = null;
    this.tick = null;
    this.render();
    this.start();
  }

  /* -------------------------------------------------------------- DOM --- */
  render() {
    const o = this.opts;
    const root = h('div', { class: 'player', role: 'dialog', 'aria-label': `Reprodutor — ${o.title}` });

    const video = h('video', { playsinline: '', preload: 'auto', crossorigin: 'anonymous' });
    video.style.display = this.demo ? 'none' : 'block';
    this.video = video;

    const signal = h('div', { class: 'player-signal' },
      o.backdrop ? h('div', { class: 'signal-bg', style: { backgroundImage: `url("${o.backdrop}")` } }) : null,
      h('div', { class: 'signal-inner' },
        o.logo ? h('img', { class: 'signal-logo', src: o.logo, alt: '' }) : null,
        h('div', { class: 'signal-name' }, o.title),
        h('div', { class: 'signal-tag' }, h('i'), o.kind === 'live' ? 'Transmissão ao vivo' : 'Reprodução simulada')),
      h('div', { class: 'signal-clock' }, 'PRIME ON • DEMO'));
    signal.style.display = this.demo ? 'grid' : 'none';
    this.signal = signal;

    const seekFill = h('i', { class: 'seek-fill', style: { width: '0%' } });
    const seekBuf = h('i', { class: 'seek-buffer', style: { width: '0%' } });
    const knob = h('i', { class: 'seek-knob', style: { left: '0%' } });
    const seek = h('div', { class: 'seek', role: 'slider', 'aria-label': 'Progresso' }, seekBuf, seekFill, knob);
    this.seek = seek; this.seekFill = seekFill; this.knob = knob;

    this.timeNow = h('span', {}, '0:00');
    this.timeTotal = h('span', {}, this.isLive ? 'AO VIVO' : fmt(this.duration));
    this.timeNowFoot = h('span', {}, '0:00');
    this.timeTotalFoot = h('span', {}, fmt(this.duration));

    const btnPlay = h('button', { class: 'pbtn is-main', title: 'Play/Pause (espaço)', onClick: () => this.toggle() }, { html: icon('pause') });
    this.btnPlay = btnPlay;

    const ctrl = h('div', { class: 'player-controls' },
      h('button', { class: 'pbtn', title: 'Voltar 10s', onClick: () => this.seekBy(-10) }, { html: icon('skipBack') }),
      btnPlay,
      h('button', { class: 'pbtn', title: 'Avançar 10s', onClick: () => this.seekBy(10) }, { html: icon('skipFwd') }),
      this.isLive ? null : this.timeNow,
      this.isLive ? null : h('span', { style: { color: 'rgba(255,255,255,.35)' } }, '/'),
      this.isLive ? null : this.timeTotal,
      h('div', { class: 'spacer' }),
      this.isLive && this.list.length ? h('button', { class: 'pbtn', title: 'Trocar canal (↑ ↓)', onClick: () => this.zap(1), style: { width: 'auto', borderRadius: '2rem', padding: '0 .9rem' } }, h('span', { class: 'lbl', style: { whiteSpace: 'nowrap' } }, 'CANAL ▾')) : null,
      h('div', { class: 'vol' },
        h('button', { class: 'pbtn', title: 'Mudo (M)', onClick: () => this.toggleMute() }, { html: icon('volume') }),
        h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: '1', onInput: (e) => this.setVolume(e.target.value) })),
      h('button', { class: 'pbtn', title: 'Tela cheia (F)', onClick: () => this.fullscreen() }, { html: icon('full') }));

    const zap = h('div', { class: 'zap-list' },
      this.list.slice(0, 6).map((it, i) => h('div', { class: `zap-item ${i === 0 ? 'is-active' : ''}` },
        h('b', {}, String(it.num || i + 1).padStart(3, '0')), h('span', { class: 'truncate' }, it.name || it.title))));
    this.zapList = zap;

    const hud = h('div', { class: 'player-hud' },
      h('div', { class: 'player-top' },
        h('div', { class: 'player-info' },
          h('div', { class: 'player-kicker' },
            this.isLive ? h('span', { class: 'badge badge-live' }, h('i', { class: 'pulse' }), 'AO VIVO') : null,
            this.demo ? h('span', { class: 'badge' }, 'DEMO') : null),
          h('div', { class: 'player-title' }, o.title),
          h('div', { class: 'player-sub' }, o.subtitle || '')),
        h('div', { class: 'player-top-actions' },
          h('button', { class: 'pbtn', title: 'Fechar (Esc)', onClick: () => this.close() }, { html: icon('close') }))),
      h('div', { class: 'player-bottom' },
        this.isLive ? null : seek,
        this.isLive ? null : h('div', { class: 'seek-times' }, this.timeNowFoot, this.timeTotalFoot),
        ctrl));

    const errBox = h('div', { class: 'player-error hidden' },
      h('div', { class: 'state' },
        h('div', { class: 'state-ico', html: icon('wifiOff') }),
        h('h3', {}, 'Não foi possível reproduzir'),
        h('p', { class: 'err-text' }, 'O stream não respondeu. Verifique a conexão e a URL do provedor.'),
        h('div', { class: 'err-code' }, 'ERRO DE REPRODUÇÃO'),
        h('button', { class: 'btn btn-primary btn-sm', onClick: () => this.retry() }, 'Tentar novamente')));
    this.errBox = errBox;

    root.append(video, signal, hud, zap, errBox);
    this.root = root;
    document.getElementById('overlays').appendChild(root);

    /* interações */
    seek.addEventListener('pointerdown', (e) => this.startSeek(e));
    root.addEventListener('pointermove', () => this.wake());
    root.addEventListener('click', (e) => {
      if (e.target === root || e.target === video || e.target === signal) this.toggle();
    });
    this.onKey = (e) => this.key(e);
    document.addEventListener('keydown', this.onKey, true);
    this.onFsChange = () => {
      const b = root.querySelector('[title^="Tela cheia"], [title^="Sair"]');
      if (b) b.innerHTML = icon(document.fullscreenElement ? 'exitFull' : 'full');
    };
    document.addEventListener('fullscreenchange', this.onFsChange);
  }

  /* ---------------------------------------------------------- playback --- */
  async start() {
    if (this.demo) {
      this.tick = setInterval(() => {
        if (!this.playing) return;
        this.current = this.isLive ? (this.current + 1) % 86400 : Math.min(this.duration, this.current + 1);
        this.paint();
      }, 1000);
      this.scheduleIdle();
      this.paint();
      return;
    }

    const url = this.opts.url;
    const isHls = /\.m3u8($|\?)/i.test(url);
    this.video.addEventListener('timeupdate', () => {
      if (!this.isLive) { this.current = this.video.currentTime; this.paint(); }
    });
    this.video.addEventListener('loadedmetadata', () => {
      if (!this.isLive && Number.isFinite(this.video.duration)) {
        this.duration = this.video.duration; this.paint();
      }
    });
    this.video.addEventListener('waiting', () => this.root.querySelector('.player-kicker')?.classList.add('is-buffering'));
    this.video.addEventListener('error', () => this.fail());
    this.video.addEventListener('play', () => { this.playing = true; this.paint(); });

    if (isHls && !this.video.canPlayType('application/vnd.apple.mpegurl')) {
      const Hls = await ensureHls();
      if (Hls?.isSupported?.()) {
        this.hls = new Hls({ lowLatencyMode: true, enableWorker: true, backBufferLength: 30 });
        this.hls.loadSource(url);
        this.hls.attachMedia(this.video);
        this.hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data?.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) this.hls.startLoad();
            else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) this.hls.recoverMediaError();
            else this.fail(data?.details || 'HLS');
          }
        });
      } else {
        this.video.src = url;
      }
    } else {
      this.video.src = url;
    }

    try {
      await this.video.play();
      this.playing = true;
    } catch {
      this.playing = false;
      this.paint();
    }
    this.scheduleIdle();
    this.paint();
  }

  fail(detail = '') {
    this.playing = false;
    this.errBox.classList.remove('hidden');
    if (detail) this.errBox.querySelector('.err-code').textContent = `ERRO: ${String(detail).slice(0, 42)}`;
    this.paint();
  }

  retry() {
    this.errBox.classList.add('hidden');
    if (this.hls) { try { this.hls.destroy(); } catch {} this.hls = null; }
    if (this.tick) { clearInterval(this.tick); this.tick = null; }
    this.start();
    toast('Tentando reconectar…', { iconName: 'retry' });
  }

  /* ------------------------------------------------------------ controle - */
  toggle() {
    if (this.demo) {
      this.playing = !this.playing;
      this.scheduleIdle();
      this.paint();
      return;
    }
    if (this.video.paused) { this.video.play().catch(() => this.fail('play()')); this.playing = true; }
    else { this.video.pause(); this.playing = false; }
    this.scheduleIdle();
    this.paint();
  }

  seekBy(delta) {
    if (this.isLive && !this.duration) { if (this.list.length) this.zap(delta > 0 ? 1 : -1); return; }
    const next = clamp((this.video?.currentTime ?? this.current) + delta, 0, this.duration || 0);
    if (this.video && !this.demo) this.video.currentTime = next;
    this.current = next;
    this.paint();
    this.wake();
  }

  setVolume(v) {
    const val = Number(v);
    if (this.video) this.video.volume = val;
    this.muted = val === 0;
    this.paint();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.video) this.video.muted = this.muted;
    const b = this.root.querySelector('.vol .pbtn');
    if (b) b.innerHTML = icon(this.muted ? 'mute' : 'volume');
    this.wake();
  }

  startSeek(e) {
    if (this.isLive && !this.duration) return;
    const rect = this.seek.getBoundingClientRect();
    const apply = (clientX) => {
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      const pos = ratio * (this.duration || 0);
      if (this.video && !this.demo) this.video.currentTime = pos;
      this.current = pos;
      this.paint();
    };
    apply(e.clientX);
    const move = (ev) => apply(ev.clientX);
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      store.setProgress(this.opts.key, this.current, this.duration);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up, { once: true });
    this.wake();
  }

  zap(dir = 1) {
    if (!this.list.length) return;
    this.zapIndex = ((this.zapIndex ?? 0) + dir + this.list.length) % this.list.length;
    const next = this.list[this.zapIndex];
    this.root.classList.add('is-zapping');
    clearTimeout(this.zapTimer);
    this.zapTimer = setTimeout(() => this.root.classList.remove('is-zapping'), 1800);
    [...this.zapList.children].forEach((n, i) => n.classList.toggle('is-active', i === this.zapIndex));
    toast(`Canal ${String(next.num || '').padStart(3, '0')} — ${next.name}`, { iconName: 'tv', ms: 1600 });
    this.opts.onZap?.(next);
    this.wake();
  }

  fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else this.root.requestFullscreen?.().catch(() => {});
  }

  /* --------------------------------------------------------------- HUD --- */
  paint() {
    const total = this.duration || 0;
    const pct = total ? clamp((this.current / total) * 100, 0, 100) : 0;
    if (this.seekFill) this.seekFill.style.width = `${pct}%`;
    if (this.knob) this.knob.style.left = `${pct}%`;
    if (this.timeNow) this.timeNow.textContent = this.isLive ? 'AO VIVO' : fmt(this.current);
    if (this.timeTotal) this.timeTotal.textContent = this.isLive ? 'AO VIVO' : fmt(total);
    if (this.timeNowFoot) this.timeNowFoot.textContent = fmt(this.current);
    if (this.timeTotalFoot) this.timeTotalFoot.textContent = fmt(total);
    if (this.btnPlay) this.btnPlay.innerHTML = icon(this.playing ? 'pause' : 'play');
  }

  wake() {
    this.root.classList.remove('is-idle');
    this.scheduleIdle();
  }

  scheduleIdle() {
    clearTimeout(this.idleTimer);
    if (!this.playing) { this.root.classList.remove('is-idle'); return; }
    this.idleTimer = setTimeout(() => {
      if (this.playing && !this.root.querySelector('.player-error:not(.hidden)')) this.root.classList.add('is-idle');
    }, 3200);
  }

  key(e) {
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); return; }
    if (k === ' ' || k === 'k') { e.preventDefault(); this.toggle(); return; }
    if (k === 'ArrowLeft') { e.preventDefault(); this.seekBy(-10); return; }
    if (k === 'ArrowRight') { e.preventDefault(); this.seekBy(10); return; }
    if (k === 'ArrowUp' && this.isLive) { e.preventDefault(); this.zap(-1); return; }
    if (k === 'ArrowDown' && this.isLive) { e.preventDefault(); this.zap(1); return; }
    if (k === 'f' || k === 'F') { e.preventDefault(); this.fullscreen(); return; }
    if (k === 'm' || k === 'M') { e.preventDefault(); this.toggleMute(); return; }
  }

  close() {
    if (this.video && !this.demo) store.setProgress(this.opts.key, this.video.currentTime, this.duration);
    else if (!this.isLive) store.setProgress(this.opts.key, this.current, this.duration);
    clearInterval(this.tick);
    clearTimeout(this.idleTimer);
    document.removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('fullscreenchange', this.onFsChange);
    if (this.hls) { try { this.hls.destroy(); } catch {} }
    if (this.video) { try { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); } catch {} }
    this.root.classList.add('is-closing');
    setTimeout(() => this.root.remove(), 180);
    if (document.fullscreenElement) document.exitFullscreen?.();
    player = null;
    this.opts.onClose?.();
  }
}

/* ------------------------------------------------------------- fachada ---- */
export function openPlayer(opts) {
  closePlayer();
  player = new Player(opts);
  return player;
}

export function closePlayer() {
  if (player) player.close();
  player = null;
}

export const isPlayerOpen = () => !!player;
