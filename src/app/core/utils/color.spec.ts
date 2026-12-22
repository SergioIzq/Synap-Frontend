import { AREA_COLORS } from '../models';
import { PALETTE } from '../theme';
import { contrast, textOn } from './color';

describe('contraste de la paleta', () => {
  for (const theme of ['light', 'dark'] as const) {
    const colors = PALETTE[theme];
    const backgrounds = [colors.page, colors.surface, colors.hover];

    it(`los textos llegan a 4,5:1 en el tema ${theme}`, () => {
      const texts = [colors.ink, colors.muted, colors.brand, colors.now, colors.overdue];
      for (const background of backgrounds) {
        for (const text of [...texts, ...Object.values(AREA_COLORS).map((c) => c[theme])]) {
          expect(contrast(text, background), `${text} sobre ${background}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`los bordes de los controles llegan a 3:1 en el tema ${theme}`, () => {
      for (const background of backgrounds) {
        expect(contrast(colors.control, background), background).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it('elige un texto legible sobre cualquier color de calendario', () => {
    for (let i = 0; i < 4096; i++) {
      const hex = '#' + [i >> 8, (i >> 4) & 15, i & 15].map((d) => d.toString(16).repeat(2)).join('');
      expect(contrast(textOn(hex), hex), hex).toBeGreaterThanOrEqual(4.5);
    }
    expect(textOn(null)).toBe('#ffffff');
    expect(textOn('rebeccapurple')).toBe('#ffffff');
  });
});
