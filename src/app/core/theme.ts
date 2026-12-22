import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * La paleta de Synap (rediseno-visual design.md D1). De aquí salen los tokens --p-* de PrimeNG, así
 * que diálogos, campos y páginas cambian a la vez. styles.scss repite solo el fondo, que hace falta
 * antes de que arranque Angular.
 */
export const PALETTE = {
  light: { page: '#eeeef6', surface: '#ffffff', hover: '#f6f6fb', ink: '#1b1838', muted: '#5d5a78', line: '#dcdbe9', control: '#7d7a9a', brand: '#4f46e5', now: '#ad4a06', overdue: '#c4314b' },
  dark: { page: '#131122', surface: '#1e1b33', hover: '#2a2643', ink: '#eeedf8', muted: '#a9a6c4', line: '#322e4d', control: '#7a75a0', brand: '#8f88ff', now: '#ffa05c', overdue: '#ff8295' },
} as const;

const { light, dark } = PALETTE;
const both = (l: string, d: string) => `light-dark(${l}, ${d})`;

/** Texto de avisos y toasts: los de Aura no llegan a 4,5:1 sobre su propio fondo. */
const noticeColors = {
  info: { color: both('{blue.700}', '{blue.300}') },
  success: { color: both('{green.800}', '{green.300}') },
  warn: { color: both('{yellow.800}', '{yellow.300}') },
  error: { color: both('{red.700}', '{red.300}') },
};

/** Los grupos de botones, un tono por debajo del fondo de página para que se vean sobre él. */
const segment = both('{surface.200}', '{surface.800}');

export const SynapTheme = definePreset(Aura, {
  primitive: { borderRadius: { md: '10px', lg: '12px', xl: '16px' } },
  semantic: {
    primary: {
      50: '{indigo.50}',
      100: '{indigo.100}',
      200: '{indigo.200}',
      300: '{indigo.300}',
      400: '{indigo.400}',
      500: '{indigo.500}',
      600: '{indigo.600}',
      700: '{indigo.700}',
      800: '{indigo.800}',
      900: '{indigo.900}',
      950: '{indigo.950}',
      color: both(light.brand, dark.brand),
      hoverColor: both('{indigo.700}', '#a5a0ff'),
      activeColor: both('{indigo.800}', '#bcb8ff'),
      contrastColor: both('#ffffff', dark.page),
    },
    surface: {
      0: '#ffffff',
      50: both(light.hover, '#f6f5fc'),
      100: both(light.page, dark.ink),
      200: both(light.line, '#dddbee'),
      300: both('#c3c1d6', '#c5c2da'),
      400: both(light.control, dark.muted),
      500: both(light.muted, '#8f8bb0'),
      600: both('#3d3a59', '#5a5580'),
      700: both(light.ink, dark.line),
      800: both(light.ink, dark.hover),
      900: both(light.ink, dark.surface),
      950: both('#131028', dark.page),
    },
    formField: {
      borderColor: both(light.control, dark.control),
      hoverBorderColor: both(light.muted, dark.muted),
      sm: { fontSize: '0.8125rem' },
    },
    content: { hoverBackground: both(light.hover, dark.hover) },
    text: { color: both(light.ink, dark.ink), hoverColor: both(light.ink, dark.ink) },
  },
  components: {
    message: noticeColors,
    toast: noticeColors,
    tag: { root: { fontSize: '0.8125rem', fontWeight: '600' } },
    button: {
      root: {
        secondary: {
          background: segment,
          hoverBackground: both('{surface.300}', '{surface.700}'),
          borderColor: segment,
          hoverBorderColor: both('{surface.300}', '{surface.700}'),
        },
        // El rojo de Aura se queda en 3,8:1 en claro.
        danger: {
          background: both(light.overdue, '{red.400}'),
          hoverBackground: both('{red.700}', '{red.300}'),
          borderColor: both(light.overdue, '{red.400}'),
          hoverBorderColor: both('{red.700}', '{red.300}'),
        },
      },
      text: { danger: { color: both(light.overdue, dark.overdue) } },
      outlined: { danger: { color: both(light.overdue, dark.overdue) } },
    },
    togglebutton: {
      root: { background: segment, checkedBackground: segment, hoverBackground: segment, borderColor: segment, checkedBorderColor: segment },
    },
  },
});
