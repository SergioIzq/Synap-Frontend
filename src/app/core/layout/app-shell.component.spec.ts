import { AppShellComponent } from './app-shell.component';

/** planificar-al-crear-tarea 2.8 (specs/web-experience «La página abierta refleja la tarea creada»). */
describe('AppShellComponent', () => {
  it.each([
    ['/app/hoy', 1],
    ['/app/calendar', 1],
    ['/app/ambitos/casa', 1],
    ['/app/habitos', 0],
    ['/app/notes', 0],
  ])('tras crear una tarea o reservarle tiempo en %s recarga %i veces', (path, times) => {
    const reload = vi.fn();
    AppShellComponent.prototype['taskChanged'].call({ currentPath: () => path, pageReload: { reload } } as unknown as AppShellComponent);
    expect(reload).toHaveBeenCalledTimes(times);
  });
});
