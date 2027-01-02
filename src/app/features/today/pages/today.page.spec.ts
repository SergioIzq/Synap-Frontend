import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { TodayService } from '../../../core/services/api/today.service';
import { TodayMoney, TodayView } from '../../../core/models';
import { AreasStore } from '../../areas/store/areas.store';
import { planTask } from '../store/plan.testing';
import { TodayStore } from '../store/today.store';
import { ConfirmationService, Confirmation } from 'primeng/api';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FocusStore } from '../../../core/stores/focus.store';
import { TodayPage } from './today.page';

/** planificar-mi-dia 2.2 y 2.5: la duración en «Hoy» y el acceso a «Planificar». */
describe('TodayPage', () => {
  const none = { items: [], total: 0 };

  const service = { money: vi.fn<() => Observable<TodayMoney>>() };
  const area = signal<string | null>(null);
  const focus = { changes: signal(0), busy: signal(false), open: vi.fn(), discard: vi.fn() };
  const confirm = vi.fn();
  const load = vi.fn();
  let current = signal<TodayView | null>(null);

  beforeEach(() => {
    area.set(null);
    focus.changes.set(0);
    [focus.open, focus.discard, confirm].forEach((fn) => fn.mockReset());
    load.mockReset().mockResolvedValue(undefined);
    service.money.mockReset().mockReturnValue(of({ status: 'not_connected' }));
  });

  function render(over: Partial<TodayView>, empty: boolean): HTMLElement {
    const view: TodayView = {
      date: '2027-01-14', areaId: null, overdue: none, events: none, calendar: null, dueToday: none, inProgress: none,
      reminders: none, resurfacedNote: null, ...over,
    };
    current = signal<TodayView | null>(view);
    TestBed.configureTestingModule({
      imports: [TodayPage],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FocusStore, useValue: focus },
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: TodayService, useValue: service },
        {
          provide: TodayStore,
          useValue: {
            view: current, area, loading: signal(false), error: signal(null), busy: signal(new Set()),
            empty: signal(empty), load,
          },
        },
        { provide: AreasStore, useValue: { roots: signal([]), ensureLoaded: vi.fn().mockResolvedValue(undefined) } },
      ],
    });
    const fixture = TestBed.createComponent(TodayPage);
    fixture.detectChanges();
    refresh = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };
    return fixture.nativeElement as HTMLElement;
  }

  let refresh: () => Promise<void>;

  const planButton = (el: HTMLElement) => Array.from(el.querySelectorAll('p-button')).find((b) => b.textContent!.includes('Planificar'));

  it('muestra la duración estimada de una tarea', () => {
    const el = render({ dueToday: { items: [planTask('a', { estimatedMinutes: 45 }), planTask('b')], total: 2 } }, false);
    const metas = Array.from(el.querySelectorAll('.task .meta')).map((meta) => meta.textContent);
    expect(metas[0]).toContain('45 min');
    expect(metas[1]).not.toContain('min');
  });

  /** habitos-con-hora 2.3. */
  it('un día solo con hábitos muestra la línea si alguno tiene hora', () => {
    const habit = { id: 'h', name: 'Gimnasio', icon: null, color: null, doneToday: true, currentStreak: 1 };
    const el = render({ habits: { items: [{ ...habit, startTime: '18:00', durationMinutes: 60 }], total: 1 } }, false);
    expect(el.querySelector('app-day-thread')!.textContent).toMatch(/Gimnasio.*Hábito, 18:00 a 19:00, cumplido/s);
    expect(el.querySelector('.habit[role=checkbox] small')!.textContent).toBe('18:00 a 19:00 · 1 día seguido');

    TestBed.resetTestingModule();
    expect(render({ habits: { items: [habit], total: 1 } }, false).querySelector('app-day-thread')).toBeNull();
  });

  /** sesiones-pomodoro 2.6 y 2.7. */
  describe('pomodoros', () => {
    const session = (id: string, from: string, to: string) => ({
      id, startUtc: `2027-01-14T${from}:00`, endUtc: `2027-01-14T${to}:00`, workedSeconds: 1500, complete: true,
      taskId: 't1', taskTitle: 'Práctica 2', areaId: 'calculo', areaName: 'Cálculo',
    });
    const three = [session('1', '10:00', '10:25'), session('2', '10:30', '10:55'), session('3', '11:00', '11:25')];

    it('un día solo con sesiones muestra la línea y cuántas faltan', () => {
      const el = render({ sessions: { items: three, total: 5 } }, false);
      expect(el.querySelector('.focus')!.textContent).toMatch(/Práctica 2.*Hecho, .*3 pomodoros, 1 h 15 min/s);
      expect(el.querySelector('.focus .time')!.textContent).not.toContain('terminado');
      expect(el.querySelector('app-day-thread .more')!.textContent).toContain('Y 2 pomodoros más');
    });

    it('descartar una del grupo pide confirmación y deja las demás', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
      const el = render({ sessions: { items: three, total: 3 } }, false);
      el.querySelector<HTMLButtonElement>('.focus .title button')!.click();
      await refresh();
      const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Descartar el de"]'));
      expect(buttons()).toHaveLength(3);
      buttons()[1].click();
      expect(focus.discard).not.toHaveBeenCalled();
      (confirm.mock.calls[0][0] as Confirmation).accept!();
      expect(focus.discard).toHaveBeenCalledWith('2');

      focus.changes.set(1);
      await refresh();
      expect(load).toHaveBeenCalledTimes(2);
      current.update((view) => ({ ...view!, sessions: { items: [three[0], three[2]], total: 2 } }));
      await refresh();
      expect(buttons()).toHaveLength(2);
      vi.unstubAllGlobals();
    });

    it('empieza con el ámbito del filtro', () => {
      area.set('universidad');
      const el = render({}, true);
      el.querySelector<HTMLButtonElement>('button[aria-label="Empezar un pomodoro"]')!.click();
      expect(focus.open).toHaveBeenCalledWith({ areaId: 'universidad' });
    });
  });

  it('ofrece «Planificar» también sin nada pendiente', () => {
    const el = render({}, true);
    expect(el.textContent).toContain('No hay nada pendiente para hoy');
    expect(planButton(el)).toBeDefined();
  });

  /** conexion-y-avisos-kash 2.2 (specs/vista-hoy «Sección Dinero en Hoy»). */
  describe('Dinero', () => {
    const notices = { accounts: [], charges: [], budgets: [], priceIncreases: [] };
    const charge = { concept: 'Seguro', amount: 340, isToday: false };
    const text = (el: HTMLElement) => el.querySelector('app-today-money')?.textContent?.replace(/\s+/g, ' ') ?? null;

    it('enseña los avisos en orden, con importes y el enlace a Kash', async () => {
      service.money.mockReturnValue(of({
        status: 'ok', webUrl: 'https://kash.test',
        notices: {
          accounts: [{ name: 'Nómina', firstNegativeOn: '2027-01-28', lowestBalance: -40.5 }],
          charges: [charge],
          budgets: [{ category: 'Ocio', spent: 120, limit: 100 }],
          priceIncreases: [{ concept: 'Netflix', previousAmount: 12.99, newAmount: 14.99 }],
        },
      }));
      const el = render({ dueToday: { items: [planTask('a')], total: 1 } }, false);
      await refresh();

      const items = Array.from(el.querySelectorAll('app-today-money li')).map((li) => li.textContent!.replace(/\s+/g, ' '));
      expect(items.map((i) => i.trim().split(':')[0].split(' ')[0])).toEqual(['Nómina', 'Seguro', 'Ocio', 'Netflix']);
      expect(items[0]).toContain('quedará en negativo');
      expect(items[1]).toContain('340,00 €');
      expect(items[1]).toContain('mañana');
      expect(el.querySelector<HTMLAnchorElement>('app-today-money a')!.href).toBe('https://kash.test/');
    });

    it('también se ve cuando no hay nada más para hoy', async () => {
      service.money.mockReturnValue(of({ status: 'ok', notices: { ...notices, charges: [charge] } }));
      const el = render({}, true);
      await refresh();
      expect(text(el)).toContain('Seguro');
    });

    it('sin conexión, sin avisos o si Synap falla, no hay sección', async () => {
      for (const answer of [of<TodayMoney>({ status: 'not_connected' }), of<TodayMoney>({ status: 'ok', notices }), throwError(() => new Error('500'))]) {
        TestBed.resetTestingModule();
        service.money.mockReturnValue(answer);
        const el = render({}, true);
        await refresh();
        expect(text(el)).toBeNull();
      }
    });

    it('un Kash lento no retrasa las tareas, y uno caído lo dice en una línea', async () => {
      service.money.mockReturnValue(NEVER);
      const slow = render({ dueToday: { items: [planTask('a')], total: 1 } }, false);
      await refresh();
      expect(slow.querySelectorAll('.task').length).toBe(1);
      expect(text(slow)).toBeNull();

      TestBed.resetTestingModule();
      service.money.mockReturnValue(of({ status: 'unavailable' }));
      const down = render({}, true);
      await refresh();
      expect(text(down)).toContain('No se ha podido consultar Kash');
    });

    it('si hay que reconectar, enlaza a Configuración', async () => {
      service.money.mockReturnValue(of({ status: 'needs_reconnect' }));
      const el = render({}, true);
      await refresh();
      expect(el.querySelector('app-today-money a')!.getAttribute('href')).toBe('/app/settings#kash');
    });

    it('con un ámbito elegido ni se pide; al quitarlo, aparece', async () => {
      area.set('montrel');
      service.money.mockReturnValue(of({ status: 'ok', notices: { ...notices, charges: [charge] } }));
      const el = render({}, true);
      await refresh();
      expect(text(el)).toBeNull();
      expect(service.money).not.toHaveBeenCalled();

      area.set(null);
      await refresh();
      await refresh();
      expect(text(el)).toContain('Seguro');
    });
  });
});
