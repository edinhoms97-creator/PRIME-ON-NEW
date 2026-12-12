import { SaxesParser } from 'saxes';
import { EPG_WINDOW } from '../core/cache.js';

const text = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

// Xtream: segundos, milissegundos ou relógio local do painel. XMLTV: data
// compacta com deslocamento próprio. Nunca aplicar o fuso duas vezes.
export function panelDate(value, offset = 0) {
  let str = String(value ?? '').trim();
  if (!str) return 0;
  if (/^\d{9,10}(?:\.\d+)?$/.test(str)) return Number(str) * 1000;
  if (/^\d{13}$/.test(str)) return Number(str);
  const compact = str.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (compact) {
    const [, y, m, d, h, min, sec, zone] = compact;
    str = `${y}-${m}-${d}T${h}:${min}:${sec || '00'}${zone || ''}`;
  } else if (!/^\d{4}-\d{2}-\d{2}[T ]/.test(str)) return 0;
  str = str.replace(' ', 'T').replace(/\s+([+-]\d{2})/, '$1');
  const absolute = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(str);
  const ms = Date.parse(absolute ? str : `${str}Z`);
  return Number.isFinite(ms) ? ms - (absolute ? 0 : offset) : 0;
}

export function serverOffset(server) {
  const local = panelDate(server.time_now);
  const base = panelDate(server.timestamp_now);
  if (local && base && Math.abs(local - base) <= 14 * 3600000) return Math.round((local - base) / 60000) * 60000;
  if (!server.timezone) return 0;
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: server.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const now = base || Math.floor(Date.now() / 1000) * 1000;
    const parts = Object.fromEntries(fmt.formatToParts(now).map(p => [p.type, Number(p.value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - now;
  } catch { return 0; }
}

function epgText(raw) {
  const value = text(raw);
  const encoded = String(raw || '').trim().replace(/[\r\n]/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (value.length < 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) return value;
  try {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(decoded) ? value : text(decoded);
  } catch { return value; } // o painel também pode mandar texto simples
}

// Há painéis que devolvem um array direto, dicionários por id/data,
// ou encapsulam os horários em data ou epg em vez de epg_listings.
export function guideEntries(data, offset) {
  const entries = [];
  const time = (...dates) => {
    for (const value of dates) {
      const ms = panelDate(value, offset);
      if (ms) return ms;
    }
    return 0;
  };
  function collect(value, depth) {
    if (!value || typeof value !== 'object' || depth > 6) return;
    if (Array.isArray(value)) {
      for (const item of value) collect(item, depth + 1);
      return;
    }
    const title = epgText(value.title || value.program_title || value.name);
    if (title && (value.title || value.start || value.start_time || value.start_timestamp || value.now_playing)) {
      const start = time(value.start_timestamp, value.start, value.start_time);
      const end = time(value.stop_timestamp, value.end_timestamp, value.end, value.stop, value.end_time, value.stop_time);
      const entry = { title, start, end, desc: epgText(value.description || value.desc || value.plot) };
      if (!start && String(value.now_playing) === '1') entries.unshift(entry);
      else entries.push(entry);
      return;
    }
    for (const [key, items] of Object.entries(value)) {
      if (/^(?:epg_listings|listings|epg|data|programs|programmes|events|results|[\d:-]+)$/i.test(key)) collect(items, depth + 1);
    }
  }
  collect(data, 0);
  return entries.sort((a, b) => a.start - b.start);
}

// Último recurso, exclusivo do guia aberto. O XML pode listar a operadora
// inteira. Ler por blocos, sem DOM, sem resolver recursos externos e sem
// armazenar o documento. Só interessam os ids da playlist e as próximas 72 h.
export async function readXmltv(body, channelIds) {
  const byChannel = new Map();
  const parser = new SaxesParser({ position: false });
  const now = Date.now();
  let item, field, channel;
  parser.on('opentag', ({ name, attributes }) => {
    if (name === 'programme') {
      channel = text(attributes.channel).toLowerCase();
      if (!channelIds.has(channel)) return;
      const start = panelDate(attributes.start);
      const end = panelDate(attributes.stop);
      if (start && start < now + EPG_WINDOW && (!end || end > now)) item = { start, end, title: '', desc: '' };
    } else if (item && (name === 'title' || name === 'desc') && !item[name]) field = name;
  });
  const collect = value => { if (item && field) item[field] = (item[field] + value).slice(0, 2048); };
  parser.on('text', collect);
  parser.on('cdata', collect);
  parser.on('closetag', ({ name }) => {
    if (name === field) field = null;
    if (name !== 'programme' || !item) return;
    item.title = text(item.title);
    item.desc = text(item.desc);
    if (item.title) {
      if (!byChannel.has(channel)) byChannel.set(channel, []);
      byChannel.get(channel).push(item);
    }
    item = null;
  });
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let lastYield = performance.now();
  const limit = 32 * 1024 * 1024;
  try {
    while (bytes < limit) {
      const { done, value } = await reader.read();
      if (done) { parser.write(decoder.decode()).close(); break; }
      for (let i = 0; i < value.length && bytes < limit; i += 65536) {
        const block = value.subarray(i, i + Math.min(65536, limit - bytes));
        parser.write(decoder.decode(block, { stream: true }));
        bytes += block.length;
        // Em aparelhos lentos, dar tempo para vídeo, foco e toques entre blocos.
        if (performance.now() - lastYield > 12) {
          await new Promise(resolve => setTimeout(resolve, 0));
          lastYield = performance.now();
        }
      }
    }
  } catch (error) {
    if (!byChannel.size) throw error; // conservar os programas completos se o XML foi truncado
  } finally { await reader.cancel().catch(() => {}); }
  return byChannel;
}
