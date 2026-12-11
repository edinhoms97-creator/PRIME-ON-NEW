/**
 * dom.js — helpers mínimos de DOM (sem framework).
 */

/** Cria elementos: h('div', {class:'x', onClick: fn}, 'texto', child) */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class' || k === 'className') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'focusable') node.dataset.focus = '1';
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    if (c instanceof Node) { node.appendChild(c); continue; }
    if (typeof c === 'object') {
      // { html: '...' } como filho: injeta markup (ícones SVG, trechos prontos)
      if (typeof c.html === 'string') {
        const t = document.createElement('template');
        t.innerHTML = c.html.trim();
        node.appendChild(t.content);
        continue;
      }
      if (typeof c.text === 'string') { node.appendChild(document.createTextNode(c.text)); continue; }
      continue;
    }
    node.appendChild(document.createTextNode(String(c)));
  }
  return node;
}

function frag(...children) {
  const f = document.createDocumentFragment();
  append(f, children);
  return f;
}

export const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
export const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); return node; };
const on = (target, type, fn, opts) => target.addEventListener(type, fn, opts);

export function debounce(fn, ms = 220) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function throttle(fn, ms = 100) {
  let last = 0, t;
  return (...args) => {
    const now = Date.now();
    if (now - last >= ms) { last = now; fn(...args); }
    else { clearTimeout(t); t = setTimeout(() => fn(...args), ms - (now - last)); }
  };
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Ícone SVG inline (stroke), catálogo enxuto usado na UI. */
const PATHS = {
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5.5h3v13H9zM14 5.5h3v13h-3z" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  bell: '<path d="M18 15.5V11a6 6 0 1 0-12 0v4.5L4.5 18h15z"/><path d="M10 21h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 13 4.5 4.5L19 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  chevronLeft: '<path d="m15 5-7 7 7 7"/>',
  chevronDown: '<path d="m5 9 7 7 7-7"/>',
  link: '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.3 1.3"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
  user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>',
  volume: '<path d="M4 9.5h3.2L12 5.5v13L7.2 14.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.2L12 5.5v13L7.2 14.5H4z"/><path d="m16 10 4 4M20 10l-4 4"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  exitFull: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  back: '<path d="M20 12H5M11 5 4.5 12 11 19"/>',
  retry: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/>',
  wifiOff: '<path d="m3 3 18 18"/><path d="M8.5 15.5a5 5 0 0 1 7 0"/><path d="M5 12a11 11 0 0 1 3.5-2.3"/><path d="M15.5 9.7A11 11 0 0 1 19 12"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01"/>',
  logout: '<path d="M15 5H6a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 6 19h9"/><path d="M17 8.5 20.5 12 17 15.5"/><path d="M10.5 12h10"/>',
  skipBack: '<path d="M17 6.5v11L8.5 12z" fill="currentColor" stroke="none"/><path d="M6 6v12"/>',
  skipFwd: '<path d="M7 6.5v11L15.5 12z" fill="currentColor" stroke="none"/><path d="M18 6v12"/>',
  star: '<path d="m12 4.3 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L4.2 10l5.4-.8z"/>',
  film: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M8 4.5v15M16 4.5v15M3.5 9.5h4.5M16 9.5h4.5M3.5 14.5h4.5M16 14.5h4.5"/>',
  tv: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="m8.5 3.5 3.5 3 3.5-3"/>',
};

export function icon(name, cls = '') {
  const p = PATHS[name] || '';
  const dark = name === 'play' || name === 'pause' || name === 'skipBack' || name === 'skipFwd';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${dark ? ' data-fill="1"' : ''}>${p}</svg>`;
}

function iconEl(name, cls) {
  const t = document.createElement('template');
  t.innerHTML = icon(name, cls).trim();
  return t.content.firstChild;
}
