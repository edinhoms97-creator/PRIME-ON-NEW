import { h, icon } from '../core/dom.js';
import { KEYS, store } from '../core/store.js';
import { control, fmt } from './player-controls.js';

export const speedLabel = n => `${Number.isInteger(n) ? n.toFixed(1) : n}x`;

export function aspectOptions(live) {
  const modes = [
    ['contain', 'Proporção original (sem corte)'],
    ['fill', live ? 'Preencher tela (sem corte)' : 'Esticar até as bordas'],
    ['16:9', '16:9'], ['4:3', '4:3'],
  ];
  if (!live) modes.push(['cover', 'Preencher com zoom (corta bordas)']);
  return modes;
}

export function pickAspect(menu, live, current, apply) {
  menu.open('aspect', 'Proporção da tela', aspectOptions(live).map(([mode, label]) =>
    menu.option(label, () => apply(mode), mode === current, mode)));
}

export function pickSpeed(menu, current, apply) {
  menu.open('speed', 'Velocidade', [.5, .75, 1, 1.25, 1.5, 2].map(n =>
    menu.option(speedLabel(n), () => apply(n), n === current, n)));
}

export function pickQuality(menu, { levels, auto, quality }, apply) {
  const items = [];
  if (auto !== false) items.push(menu.option('Automática', () => apply(-1), quality === -1, -1));
  for (const level of [...levels].sort((a, b) => b.height - a.height || b.bitrate - a.bitrate)) {
    const resolution = level.height ? `${level.height}p` : '';
    const rate = level.bitrate ? `${Math.round(level.bitrate / 1000)} kb/s` : '';
    const label = [resolution, rate].filter(Boolean).join('  •  ') || level.label || `Vídeo ${level.id + 1}`;
    items.push(menu.option(label, () => apply(level.id), quality === level.id, level.id));
  }
  menu.open('quality', 'Qualidade', items);
}

const languages = { por: 'Português', pt: 'Português', en: 'Inglês', eng: 'Inglês', es: 'Espanhol', spa: 'Espanhol',
  fra: 'Francês', fr: 'Francês', it: 'Italiano', ita: 'Italiano', de: 'Alemão', deu: 'Alemão', jpn: 'Japonês', ja: 'Japonês' };

function trackName({ label, language }, i) {
  const code = language?.toLowerCase() || '';
  return label || languages[code.split('-')[0]] || (code && code !== 'und' ? code.toUpperCase() : `Faixa ${i + 1}`);
}

export function pickTracks(menu, { audio = [], subtitles = [] }, apply) {
  const items = [];
  function add(kind, title, tracks) {
    items.push(h('h3', {}, title));
    if (kind === 'subtitles') items.push(menu.option('Desativadas', () => apply(kind, -1),
      !tracks.some(t => t.selected), 'subtitles:-1'));
    const names = tracks.map(trackName);
    tracks.forEach((t, i) => {
      const name = names[i];
      const distinct = names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} • ${i + 1}`;
      items.push(menu.option(distinct, () => apply(kind, t.id), t.selected, `${kind}:${t.id}`));
    });
  }
  if (audio.length > 1) add('audio', 'Áudio', audio);
  if (subtitles.length) add('subtitles', 'Legendas', subtitles);
  menu.open('tracks', 'Áudio e legendas', items);
}

export function pickEpisode(menu, episodes, current, apply) {
  // Algumas fichas anunciam temporadas vazias. Exibir só as reproduzíveis.
  const seasons = [...new Set(episodes.map(ep => ep.season))];
  let season = seasons.indexOf(current.season);
  function shift(delta) {
    if (season + delta < 0 || season + delta >= seasons.length) return;
    season += delta;
    render();
  }
  function render() {
    const prev = control('Temporada anterior', 'chevronLeft', () => shift(-1), 'mini');
    const next = control('Próxima temporada', 'chevronRight', () => shift(1), 'mini');
    prev.disabled = season === 0;
    next.disabled = season === seasons.length - 1;
    const items = [h('div', { class: 'player-season' }, seasons.length > 1 && prev,
      h('b', {}, seasons[season] ? `Temporada ${seasons[season]}` : 'Especiais'), seasons.length > 1 && next)];
    for (const ep of episodes) {
      if (ep.season !== seasons[season]) continue;
      const item = menu.option(`${ep.ep}. ${ep.title}`, () => apply(ep), ep.id === current.id, ep.id);
      const progress = store.getProgress(KEYS.episode(ep));
      if (progress?.dur && progress.pos > 0) item.appendChild(h('small', {}, `${Math.round(progress.pos / progress.dur * 100)}%`));
      items.push(item);
    }
    menu.open('episodes', 'Episódios', items, shift);
  }
  render();
}

export function information(menu, opts, duration, features) {
  const { width, height } = features;
  const format = [duration ? fmt(duration) : '', width && height ? `${width} × ${height}` : ''].filter(Boolean).join('  •  ');
  menu.open('info', 'Informações', [h('h3', {}, opts.title), h('p', {}, opts.subtitle),
    h('p', {}, opts.metadata), h('p', {}, opts.plot), h('p', {}, format)]);
}

export function settings(menu, entries) {
  menu.open('settings', 'Configurações', entries.filter(Boolean).map(([label, action]) => {
    const option = menu.option(label, action);
    option.appendChild(h('i', { html: icon('chevronRight') }));
    return option;
  }));
}
