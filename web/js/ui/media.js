import { h } from '../core/dom.js';

// Os três transportes notificam o mesmo HUD com tempos em segundos. Cada
// troca de canal cria um transporte novo; eventos atrasados são descartados.
export function createMedia(frame, opts, notify) {
  if (opts.demo) return new DemoMedia(frame, opts, notify);
  if (globalThis.PrimeNative?.mediaStart) return new AndroidMedia(frame, opts, notify);
  return new BrowserMedia(frame, opts, notify);
}

let nextId = 0;
class AndroidMedia {
  constructor(frame, opts, notify) {
    this.id = ++nextId;
    this.area = frame.parentElement;
    this.opts = opts;
    this.bridge = globalThis.PrimeNative;
    window.primeMediaEvent = (id, type, position, duration, buffered, code) => {
      if (id === this.id) notify({ type, position, duration, buffered, code });
    };
  }
  start() {
    const o = this.opts;
    this.bridge.mediaStart(this.id, o.url, o.startAt, o.kind === 'live', o.muted ? 0 : o.volume, o.cover);
    if (o.kind === 'live' && this.bridge.mediaBounds) {
      this.sync = () => {
        // Em tela cheia, usar exatamente a área nativa dos filmes, sem
        // arredondar de pixels físicos para pixels CSS e de volta.
        if (!this.area.closest('.is-preview')) return this.bridge.mediaBounds(this.id, 0, 0, 1, 1);
        const { left, top, right, bottom } = this.area.getBoundingClientRect();
        if (right > left && bottom > top) this.bridge.mediaBounds(this.id,
          left / innerWidth, top / innerHeight, right / innerWidth, bottom / innerHeight);
      };
      this.resize = new ResizeObserver(this.sync);
      this.resize.observe(this.area);
      window.addEventListener('resize', this.sync);
      this.sync();
    }
  }
  play(on) { this.bridge.mediaPlay(this.id, on); }
  seek(seconds) { this.bridge.mediaSeek(this.id, seconds); }
  volume(level, muted) { this.bridge.mediaVolume(this.id, muted ? 0 : level); }
  aspect(cover) { this.bridge.mediaCover(this.id, cover); }
  destroy() {
    this.resize?.disconnect();
    if (this.sync) window.removeEventListener('resize', this.sync);
    delete window.primeMediaEvent;
    this.bridge.mediaStop(this.id);
  }
}

const libraries = new Map();
function library(name, file) {
  if (window[name]) return Promise.resolve(window[name]);
  if (!libraries.has(name)) {
    const script = document.createElement('script');
    const loaded = new Promise((resolve, reject) => {
      script.onload = () => window[name] ? resolve(window[name]) : reject(new Error());
      script.onerror = () => reject(new Error());
    }).finally(() => { libraries.delete(name); script.remove(); });
    libraries.set(name, loaded);
    script.src = `./vendor/${file}`;
    document.head.appendChild(script);
  }
  return libraries.get(name);
}

class BrowserMedia {
  constructor(frame, opts, notify) {
    this.opts = opts;
    this.autoPlay = true;
    this.notify = event => { if (!this.closed) notify(event); };
    // Não definir crossorigin em vídeo direto: o navegador pode tocar um MP4
    // remoto sem CORS. HLS via MSE e MPEG-TS ainda dependem do provedor.
    const video = h('video', { playsinline: true, preload: 'auto', disablepictureinpicture: true });
    this.video = video;
    this.volume(opts.volume, opts.muted);
    frame.appendChild(video);
    const send = type => {
      const ranges = video.buffered;
      const buffered = ranges.length ? ranges.end(ranges.length - 1) : 0;
      this.notify({ type, position: video.currentTime, duration: video.duration, buffered });
    };
    video.addEventListener('loadedmetadata', () => {
      if (this.closed) return;
      if (opts.startAt && opts.startAt < video.duration - 2) this.seek(opts.startAt);
      send('time');
    });
    video.addEventListener('durationchange', () => send('time'));
    video.addEventListener('timeupdate', () => send('time'));
    video.addEventListener('playing', () => send('playing'));
    video.addEventListener('pause', () => { if (!video.ended) send('paused'); });
    video.addEventListener('waiting', () => { if (!video.paused) send('waiting'); });
    video.addEventListener('ended', () => send('ended'));
    video.addEventListener('error', () => {
      const code = { 2: 'network', 3: 'decode', 4: 'format' }[video.error?.code];
      this.notify({ type: 'error', code: code || 'stream' });
    });
  }

  async start() {
    const { url, kind } = this.opts;
    const video = this.video;
    try {
      if (/\.m3u8($|\?)/i.test(url) && (window.MediaSource || !video.canPlayType('application/vnd.apple.mpegurl'))) {
        const Hls = await library('Hls', 'hls.light.min.js');
        if (this.closed) return;
        if (!Hls.isSupported()) {
          if (!video.canPlayType('application/vnd.apple.mpegurl')) throw new Error();
          video.src = url;
          if (this.autoPlay) this.play(true);
          return;
        }
        const hls = new Hls({ enableWorker: true, backBufferLength: 30, debug: false });
        this.transport = hls;
        hls.on(Hls.Events.ERROR, (_, error) => {
          if (!error.fatal || this.closed) return;
          this.notify({ type: 'error', code: error.type === Hls.ErrorTypes.NETWORK_ERROR ? 'network' : 'decode' });
        });
        hls.attachMedia(video);
        hls.loadSource(url);
      } else if (/\.ts($|\?)/i.test(url) && !video.canPlayType('video/mp2t')) {
        const ts = await library('mpegts', 'mpegts.js');
        if (this.closed) return;
        if (!ts.isSupported()) throw new Error();
        ts.LoggingControl.enableAll = false;
        const stream = ts.createPlayer({ type: 'mpegts', isLive: kind === 'live', url }, { autoCleanupSourceBuffer: true });
        this.transport = stream;
        stream.on(ts.Events.ERROR, type => {
          this.notify({ type: 'error', code: type === ts.ErrorTypes.NETWORK_ERROR ? 'network' : 'decode' });
        });
        stream.attachMediaElement(video);
        stream.load();
      } else {
        video.src = url;
      }
      if (!this.closed && this.autoPlay) this.play(true);
    } catch { this.notify({ type: 'error', code: 'format' }); }
  }

  play(on) {
    this.autoPlay = on;
    if (!on) { this.video.pause(); return; }
    this.video.play().catch(err => {
      if (err.name === 'NotAllowedError') this.notify({ type: 'paused', code: 'gesture' });
      else if (err.name !== 'AbortError') this.notify({ type: 'error', code: 'format' });
    });
  }
  seek(seconds) {
    try { this.video.currentTime = seconds; } catch { /* aguardando metadados */ }
  }
  volume(level, muted) { this.video.volume = level; this.video.muted = muted; }
  destroy() {
    this.closed = true;
    this.video.pause();
    try { this.transport?.destroy(); } catch { /* o stream já encerrou */ }
    this.video.removeAttribute('src');
    this.video.load();
    this.video.remove();
  }
}

function demoDuration(text) {
  const hours = String(text).match(/(\d+)\s*h\s*(\d+)?/i);
  if (hours) return (Number(hours[1]) * 60 + Number(hours[2] || 0)) * 60;
  return (Number(String(text).match(/(\d+)\s*min/i)?.[1]) || 60) * 60;
}

/** A simulação só é instanciada pelo provedor de demonstração. */
class DemoMedia {
  constructor(frame, opts, notify) {
    this.notify = notify;
    this.position = opts.startAt;
    this.duration = opts.kind === 'live' ? 0 : demoDuration(opts.duration);
    this.signal = h('div', { class: 'player-signal' },
      opts.backdrop ? h('img', { class: 'signal-bg', src: opts.backdrop, alt: '' }) : null,
      h('div', { class: 'signal-inner' },
        opts.logo ? h('img', { class: 'signal-logo', src: opts.logo, alt: '' }) : null,
        h('div', { class: 'signal-name' }, opts.title),
        h('div', { class: 'signal-tag' }, h('i'), this.duration ? 'Reprodução simulada' : 'Transmissão ao vivo')),
      h('div', { class: 'signal-clock' }, 'PRIME ON • DEMO'));
    frame.appendChild(this.signal);
  }
  start() {
    this.play(true);
    this.tick = setInterval(() => {
      if (!this.playing || !this.duration) return;
      this.position++;
      if (this.position >= this.duration) {
        this.playing = false;
        this.notify({ type: 'ended', position: this.duration, duration: this.duration });
      } else this.notify({ type: 'time', position: this.position, duration: this.duration });
    }, 1000);
  }
  play(on) {
    this.playing = on;
    this.notify({ type: on ? 'playing' : 'paused', position: this.position, duration: this.duration });
  }
  seek(seconds) { this.position = seconds; }
  destroy() { clearInterval(this.tick); this.signal.remove(); }
}
