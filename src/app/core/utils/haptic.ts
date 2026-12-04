/**
 * Vibración corta para confirmar una acción táctil, como en las apps nativas (specs/experiencia-movil
 * «Respuesta táctil de app nativa»). Solo existe en Android: Safari en iOS no tiene la Vibration API
 * y la llamada se ignora sin error.
 */
export type HapticKind = 'light' | 'success' | 'warn' | 'error';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  success: 12,
  warn: [10, 60, 10],
  error: [20, 50, 20, 50, 20],
};

export function haptic(kind: HapticKind = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Algunos navegadores la bloquean hasta que el usuario interactúa con la página.
  }
}

/** Pantalla táctil: activa los comportamientos móviles (gestos, snackbar, hoja de acciones…). */
export function isTouch(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** App instalada (sin barra del navegador), también en iOS. */
export function isStandalone(): boolean {
  return (
    (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
    (typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}
