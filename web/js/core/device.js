// A densidade da saída HDMI não distingue um celular de uma TV. O Android
// informa se há toque fora do modo TV; o identificador cobre também Fire TV.
const touch = globalThis.PrimeNative?.canOpenQuickAccess?.();
export const television = touch === false || /\b(tv|tvbox|smart[- ]?tv|googletv|hbbtv|aft\w+)\b/i.test(navigator.userAgent);
export const tapQuickAccess = !television && (touch ?? navigator.maxTouchPoints > 0);
