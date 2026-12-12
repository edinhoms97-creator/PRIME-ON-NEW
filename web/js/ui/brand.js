import { tvAgent } from './device.js';

/** A abertura é local e não bloqueia a restauração da sessão ou da playlist. */
export function dismissSplash() {
  const splash = document.getElementById('splash');
  const tv = tvAgent();
  splash.classList.toggle('is-tv', tv);
  let limit = setTimeout(remove, 6500);
  function remove() {
    if (!splash.isConnected) return;
    clearTimeout(limit);
    splash.remove();
    globalThis.PrimeNative?.splashReady?.();
  }
  async function loaded() {
    if (!splash.naturalWidth || !splash.naturalHeight) return remove();
    try { await splash.decode?.(); } catch { /* alguns WebViews só implementam load */ }
    // A decodificação pode terminar antes de o compositor enviar o primeiro
    // quadro. Não descontar esse tempo dos milissegundos de exposição.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!splash.isConnected) return;
      clearTimeout(limit);
      limit = setTimeout(remove, tv ? 2800 : 2500);
      splash.classList.add('is-ready');
    }));
  }
  splash.addEventListener('animationend', remove, { once: true });
  if (splash.complete) loaded();
  else {
    splash.addEventListener('load', loaded, { once: true });
    splash.addEventListener('error', remove, { once: true });
  }
}
