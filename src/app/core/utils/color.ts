/** Contraste WCAG entre colores «#rrggbb» (specs/web-experience «Textos legibles en los dos temas»). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/**
 * Blanco o negro, el que mejor se lea sobre un color que no elegimos (los calendarios traen el suyo).
 * Negro puro y no la tinta: es lo único que asegura 4,5:1 con cualquier color. Sin un color que se
 * entienda, blanco, que es el texto sobre el color de marca.
 */
export function textOn(background: string | null | undefined): '#ffffff' | '#000000' {
  if (!background || !/^#[0-9a-f]{6}/i.test(background)) return '#ffffff';
  return contrast('#ffffff', background) >= contrast('#000000', background) ? '#ffffff' : '#000000';
}
