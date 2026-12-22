import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TodayView } from '../../../core/models';
import { AreasStore } from '../../areas/store/areas.store';
import { planTask } from '../store/plan.testing';
import { TodayStore } from '../store/today.store';
import { TodayPage } from './today.page';

/** planificar-mi-dia 2.2 y 2.5: la duración en «Hoy» y el acceso a «Planificar». */
describe('TodayPage', () => {
  const none = { items: [], total: 0 };

  function render(over: Partial<TodayView>, empty: boolean): HTMLElement {
    const view: TodayView = {
      date: '2027-01-14', areaId: null, overdue: none, events: none, calendar: null, dueToday: none, inProgress: none,
      reminders: none, resurfacedNote: null, ...over,
    };
    TestBed.configureTestingModule({
      imports: [TodayPage],
      providers: [
        provideRouter([]),
        {
          provide: TodayStore,
          useValue: {
            view: signal(view), area: signal(null), loading: signal(false), error: signal(null), busy: signal(new Set()),
            empty: signal(empty), load: vi.fn().mockResolvedValue(undefined),
          },
        },
        { provide: AreasStore, useValue: { roots: signal([]), ensureLoaded: vi.fn().mockResolvedValue(undefined) } },
      ],
    });
    const fixture = TestBed.createComponent(TodayPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const planButton = (el: HTMLElement) => Array.from(el.querySelectorAll('p-button')).find((b) => b.textContent!.includes('Planificar'));

  it('muestra la duración estimada de una tarea', () => {
    const el = render({ dueToday: { items: [planTask('a', { estimatedMinutes: 45 }), planTask('b')], total: 2 } }, false);
    const metas = Array.from(el.querySelectorAll('.task .meta')).map((meta) => meta.textContent);
    expect(metas[0]).toContain('45 min');
    expect(metas[1]).not.toContain('min');
  });

  it('ofrece «Planificar» también sin nada pendiente', () => {
    const el = render({}, true);
    expect(el.textContent).toContain('No hay nada pendiente para hoy');
    expect(planButton(el)).toBeDefined();
  });
});
