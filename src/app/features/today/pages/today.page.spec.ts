import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { TodayService } from '../../../core/services/api/today.service';
import { TodayMoney, TodayView } from '../../../core/models';
import { AreasStore } from '../../areas/store/areas.store';
import { planTask } from '../store/plan.testing';
import { TodayStore } from '../store/today.store';
import { TodayPage } from './today.page';

/** planificar-mi-dia 2.2 y 2.5: la duración en «Hoy» y el acceso a «Planificar». */
describe('TodayPage', () => {
  const none = { items: [], total: 0 };

  const service = { money: vi.fn<() => Observable<TodayMoney>>() };
  const area = signal<string | null>(null);

  beforeEach(() => {
    area.set(null);
    service.money.mockReset().mockReturnValue(of({ status: 'not_connected' }));
  });

  function render(over: Partial<TodayView>, empty: boolean): HTMLElement {
    const view: TodayView = {
      date: '2027-01-14', areaId: null, overdue: none, events: none, calendar: null, dueToday: none, inProgress: none,
      reminders: none, resurfacedNote: null, ...over,
    };
    TestBed.configureTestingModule({
      imports: [TodayPage],
      providers: [
        provideRouter([]),
        { provide: TodayService, useValue: service },
        {
          provide: TodayStore,
          useValue: {
            view: signal(view), area, loading: signal(false), error: signal(null), busy: signal(new Set()),
            empty: signal(empty), load: vi.fn().mockResolvedValue(undefined),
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
