// Telas de toque, resolução ou o termo Mobile sozinhos também ocorrem em boxes.
export function tvAgent() {
  return /\b(?:AFT\w*|BRAVIA|TV|TVBOX|SMART[-_ ]?TV|Tizen|web[O0]S|HbbTV|Vizio|GoogleTV|AndroidTV|Fire[-_ ]?(?:TV|Stick)|MiBox|Shield)\b/i.test(navigator.userAgent);
}

export function playerPhone() {
  if (tvAgent()) return false;
  const bridge = globalThis.PrimeNative;
  // No APK vale a configuração física do aparelho, nunca o tamanho do WebView.
  if (bridge) return bridge.isPhone?.() === true;
  const mobile = /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent);
  return mobile && navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches &&
    Math.min(screen.width, screen.height) < 600;
}
