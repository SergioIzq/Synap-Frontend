export interface NavItem {
  path: string;
  label: string;
  icon: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Todas las secciones, agrupadas (specs/web-experience «Navigation adapts to screen size»). De aquí
 * salen el panel lateral, las pestañas y la hoja «Más» del móvil, y los destinos de la búsqueda.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Mi día',
    items: [
      { path: '/app/hoy', label: 'Hoy', icon: 'pi pi-sun' },
      { path: '/app/calendar', label: 'Calendario', icon: 'pi pi-calendar' },
      { path: '/app/habitos', label: 'Hábitos', icon: 'pi pi-chart-line' },
      { path: '/app/diario', label: 'Diario', icon: 'pi pi-pencil' },
    ],
  },
  {
    label: 'Lo que sé',
    items: [
      { path: '/app/notes', label: 'Notas', icon: 'pi pi-book' },
      { path: '/app/assistant', label: 'Asistente', icon: 'pi pi-comments' },
    ],
  },
  {
    label: 'Organizar',
    items: [
      { path: '/app/bandeja', label: 'Bandeja', icon: 'pi pi-inbox' },
      { path: '/app/ambitos', label: 'Ámbitos', icon: 'pi pi-sitemap' },
      { path: '/app/reminders', label: 'Recordatorios', icon: 'pi pi-bell' },
      { path: '/app/revision', label: 'Revisión semanal', icon: 'pi pi-check-circle' },
    ],
  },
];

export const SETTINGS_NAV: NavItem = { path: '/app/settings', label: 'Configuración', icon: 'pi pi-cog' };

/** La bandeja lleva el contador de pendientes. */
export const INBOX_PATH = '/app/bandeja';

export const NAV_ITEMS: readonly NavItem[] = [...NAV_GROUPS.flatMap((group) => group.items), SETTINGS_NAV];

/** Pestañas del móvil: Hoy · Notas · «+» · Ámbitos · Asistente (movil-app-instalada D6). */
export const TAB_NAV: readonly NavItem[] = ['/app/hoy', '/app/notes', '/app/ambitos', '/app/assistant'].map(
  (path) => NAV_ITEMS.find((item) => item.path === path)!,
);

/** La hoja «Más»: los mismos grupos sin lo que ya tiene pestaña. */
export const MORE_GROUPS: readonly NavGroup[] = NAV_GROUPS.map((group) => ({
  ...group,
  items: group.items.filter((item) => !TAB_NAV.includes(item)),
})).filter((group) => group.items.length > 0);
