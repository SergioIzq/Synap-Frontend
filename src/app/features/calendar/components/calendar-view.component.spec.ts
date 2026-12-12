import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CalendarViewComponent, toFcTask } from './calendar-view.component';
import { TaskSummary } from '../../../core/models';
import { CalendarStore } from '../store/calendar.store';
import { signal, computed } from '@angular/core';
import { CalendarDto, CalendarEventDto } from '../services/calendar.models';
import { AreasStore } from '../../areas/store/areas.store';

const areasStub = {
  loaded: signal(true).asReadonly(),
  roots: signal([{ id: 'work', name: 'Trabajo' }]).asReadonly(),
  rootIdOf: (id: string) => id,
  ensureLoaded: vi.fn().mockResolvedValue(undefined),
};

const calendarStub = (): CalendarDto => ({
  id: 'cal-1', name: 'Personal', color: '#3b82f6', areaId: null, enabled: true, lastSyncedAt: null,
});

function makeStoreSpy(cals: CalendarDto[], events: CalendarEventDto[] = []) {
  return {
    loadCalendars: vi.fn().mockResolvedValue(undefined),
    loadEvents: vi.fn().mockResolvedValue(undefined),
    requestSync: vi.fn().mockResolvedValue(undefined),
    setArea: vi.fn(),
    toggleCalendarVisibility: vi.fn(),
    setShowTasks: vi.fn(),
    reset: vi.fn(),
    calendars: signal(cals).asReadonly(),
    events: signal(events).asReadonly(),
    visibleEvents: computed(() => events),
    visibleTasks: computed(() => [] as TaskSummary[]),
    showTasks: signal(true).asReadonly(),
    hasCalendar: computed(() => cals.length > 0),
    area: signal('all').asReadonly(),
    hiddenCalendars: signal(new Set<string>()).asReadonly(),
    syncing: signal(false).asReadonly(),
    syncWait: signal(0).asReadonly(),
    loading: signal(false).asReadonly(),
    error: signal<string | null>(null).asReadonly(),
    syncError: signal<string | null>(null).asReadonly(),
  };
}

describe('CalendarViewComponent', () => {
  it('shows no-calendar message when user has no calendars', async () => {
    TestBed.configureTestingModule({
      imports: [CalendarViewComponent],
      providers: [provideRouter([]), { provide: CalendarStore, useValue: makeStoreSpy([]) }, { provide: AreasStore, useValue: areasStub }],
    });
    const fixture = TestBed.createComponent(CalendarViewComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const noCalEl = fixture.debugElement.query(By.css('.no-calendar'));
    expect(noCalEl).toBeTruthy();
    expect(noCalEl.nativeElement.textContent).toContain('Configuración');
  });

  it('shows the toolbar when user has calendars', async () => {
    const spy = makeStoreSpy([calendarStub()]);
    TestBed.configureTestingModule({
      imports: [CalendarViewComponent],
      providers: [provideRouter([]), { provide: CalendarStore, useValue: spy }, { provide: AreasStore, useValue: areasStub }],
    });
    const fixture = TestBed.createComponent(CalendarViewComponent);
    // Avoid FullCalendar DOM rendering in unit tests (needs a real DOM)
    vi.spyOn(fixture.componentInstance as unknown as { initCalendar(): void }, 'initCalendar').mockImplementation(() => undefined);
    fixture.detectChanges();
    await fixture.whenStable();

    const toolbar = fixture.debugElement.query(By.css('.toolbar'));
    expect(toolbar).toBeTruthy();
  });

  it('shows calendar toggles for each calendar', async () => {
    const twoCalendars = [calendarStub(), { ...calendarStub(), id: 'cal-2', name: 'Trabajo', areaId: 'work' }];
    const spy = makeStoreSpy(twoCalendars);
    TestBed.configureTestingModule({
      imports: [CalendarViewComponent],
      providers: [provideRouter([]), { provide: CalendarStore, useValue: spy }, { provide: AreasStore, useValue: areasStub }],
    });
    const fixture = TestBed.createComponent(CalendarViewComponent);
    vi.spyOn(fixture.componentInstance as unknown as { initCalendar(): void }, 'initCalendar').mockImplementation(() => undefined);
    fixture.detectChanges();
    await fixture.whenStable();

    const toggles = fixture.debugElement.queryAll(By.css('.cal-toggle'));
    expect(toggles.length).toBe(2);
  });

  /** specs/tareas «Tareas con fecha límite en la vista Calendario». */
  it('ofrece el interruptor «Mostrar tareas», que llega al store', async () => {
    const spy = makeStoreSpy([calendarStub()]);
    TestBed.configureTestingModule({
      imports: [CalendarViewComponent],
      providers: [provideRouter([]), { provide: CalendarStore, useValue: spy }, { provide: AreasStore, useValue: areasStub }],
    });
    const fixture = TestBed.createComponent(CalendarViewComponent);
    vi.spyOn(fixture.componentInstance as unknown as { initCalendar(): void }, 'initCalendar').mockImplementation(() => undefined);
    fixture.detectChanges();
    await fixture.whenStable();

    const label = fixture.debugElement.query(By.css('.tasks-switch'));
    expect(label.nativeElement.textContent).toContain('Mostrar tareas');
    const input = label.query(By.css('input')).nativeElement as HTMLInputElement;
    input.click();
    fixture.detectChanges();
    expect(spy.setShowTasks).toHaveBeenCalledWith(false);
  });

  describe('toFcTask', () => {
    const task = (over: Partial<TaskSummary> = {}) =>
      ({
        id: 't1', title: 'Entregar práctica 2', status: 'todo', priority: 'high', dueDate: '2026-12-15',
        areaId: 'a1', areaName: 'Cálculo', areaColor: 'green', checklistDone: 0, checklistTotal: 0, ...over,
      }) as TaskSummary;
    type FcTask = { start: string; allDay: boolean; editable: boolean; classNames: string[]; extendedProps: { taskId: string; taskColor: string } };

    it('es de día completo en su fecha límite, de solo lectura y con el color de su elemento', () => {
      const ev = toFcTask(task(), '2026-12-01') as FcTask;
      expect(ev.start).toBe('2026-12-15');
      expect(ev.allDay).toBe(true);
      expect(ev.editable).toBe(false);
      expect(ev.classNames).toEqual(['synap-task']);
      expect(ev.extendedProps).toEqual({ taskId: 't1', taskColor: '#22c55e' });
    });

    it('marca las hechas como tachadas y las vencidas no hechas como resaltadas', () => {
      expect((toFcTask(task({ status: 'done', dueDate: '2026-11-01' }), '2026-12-01') as FcTask).classNames).toContain('synap-task--done');
      expect((toFcTask(task({ dueDate: '2026-11-01' }), '2026-12-01') as FcTask).classNames).toContain('synap-task--overdue');
    });
  });
});
