import { routes } from '../../app.routes';
import { MORE_GROUPS, NAV_GROUPS, NAV_ITEMS, SETTINGS_NAV, TAB_NAV } from './nav';

describe('navegación', () => {
  it('ofrece todas las secciones de las rutas', () => {
    const children = routes.find((route) => route.path === 'app')!.children!;
    // Las plantillas se abren desde «Ámbitos», el plan del día desde «Hoy» y una tarea, desde donde se muestre.
    const inside = ['', 'plantillas', 'hoy/planificar', 'tareas/:id'];
    const sections = children.map((route) => route.path!).filter((path) => !inside.includes(path));

    expect(NAV_ITEMS.map((item) => item.path).sort()).toEqual(sections.map((path) => `/app/${path}`).sort());
  });

  it('reparte las secciones en tres grupos', () => {
    expect(NAV_GROUPS.map((group) => [group.label, ...group.items.map((item) => item.label)])).toEqual([
      ['Mi día', 'Hoy', 'Calendario', 'Hábitos', 'Diario'],
      ['Lo que sé', 'Notas', 'Asistente'],
      ['Organizar', 'Bandeja', 'Ámbitos', 'Recordatorios', 'Revisión semanal'],
    ]);
  });

  it('en móvil cada sección está en una pestaña o en «Más»', () => {
    const more = MORE_GROUPS.flatMap((group) => group.items);
    expect(TAB_NAV.map((item) => item.label)).toEqual(['Hoy', 'Notas', 'Ámbitos', 'Asistente']);
    expect(new Set([...TAB_NAV, ...more, SETTINGS_NAV])).toEqual(new Set(NAV_ITEMS));
    expect(more.length + TAB_NAV.length + 1).toBe(NAV_ITEMS.length);
  });
});
