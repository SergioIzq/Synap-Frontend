import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { CalendarViewComponent, toFcEvent, toFcHabit, toFcTask } from './calendar-view.component';
import { HabitOccurrence, TaskSummary, areaTone } from '../../../core/models';
import { FocusStore } from '../../../core/stores/focus.store';
import { CalendarStore } from '../store/calendar.store';
import { signal, computed } from '@angular/core';
import { CalendarDto, CalendarEventDto } from '../services/calendar.models';
import { CalendarService } from '../services/calendar.service';
import { TimeBlockActions } from '../services/time-block-actions.service';
import { AreasStore } from '../../areas/store/areas.store';

const areasStub = {
  loaded: signal(true).asReadonly(),
  roots: signal([{ id: 'work', name: 'Trabajo' }]).asReadonly(),
  rootIdOf: (id: string) => id,
  options: signal([]).asReadonly(),
  ensureLoaded: vi.fn().mockResolvedValue(undefined),
};

const actions = { move: vi.fn(), confirmRemove: vi.fn() };

const calendarStub = (): CalendarDto => ({
  id: 'cal-1', name: 'Personal', color: '#3b82f6', areaId: null, enabled: true, lastSyncedAt: null,
});

function makeStoreSpy(cals: CalendarDto[], events: CalendarEventDto[] = []) {
  return {
    loadCalendars: vi.fn().mockResolvedValue(undefined),
    loadEvents: vi.fn().mockResolvedValue(undefined),
    refreshEvents: vi.fn().mockResolvedValue(undefined),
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
    visibleHabits: signal<HabitOccurrence[]>([]),
    showUntimedHabits: signal(false).asReadonly(),
    setShowUntimedHabits: vi.fn(),
    markHabit: vi.fn(),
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
      providers: [provideRouter([]), { provide: CalendarStore, useValue: makeStoreSpy([]) }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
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
      providers: [provideRouter([]), { provide: CalendarStore, useValue: spy }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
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
      providers: [provideRouter([]), { provide: CalendarStore, useValue: spy }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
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
      providers: [provideRouter([]), { provide: CalendarStore, useValue: spy }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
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

  /** specs/bloques-de-tiempo «Bloques en la vista Calendario» y «Arrastrar un bloque». */
  describe('bloques de tiempo', () => {
    const start = '2027-01-14T10:00:00Z';
    const event = (over: Partial<CalendarEventDto> = {}): CalendarEventDto => ({
      id: 'e1', calendarId: 'cal-1', title: 'Preparar la demo', start, end: '2027-01-14T11:30:00Z', allDay: false, date: null,
      location: null, description: null, recurring: false, color: '#3b82f6', areaId: null, areaName: null, ...over,
    });
    const block = { eventId: 'b1', taskId: 't1', taskDone: false, movable: true };
    interface Fc { startEditable: boolean; durationEditable: boolean; classNames: string[] }
    interface View {
      selectedEvent: { set(e: CalendarEventDto | null): void; (): CalendarEventDto | null };
      saveDragged(e: object, revert: () => void): Promise<void>;
    }

    function render(events: CalendarEventDto[]) {
      const store = makeStoreSpy([calendarStub()], events);
      TestBed.configureTestingModule({
        imports: [CalendarViewComponent],
        providers: [provideRouter([]), { provide: CalendarStore, useValue: store }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
      });
      const fixture = TestBed.createComponent(CalendarViewComponent);
      const view = fixture.componentInstance as unknown as View;
      vi.spyOn(view as unknown as { initCalendar(): void }, 'initCalendar').mockImplementation(() => undefined);
      fixture.detectChanges();
      return { fixture, view, store };
    }

    it('solo se arrastran los bloques que pueden moverse', () => {
      const editable = (e: CalendarEventDto) => { const fc = toFcEvent(e) as Fc; return [fc.startEditable, fc.durationEditable]; };
      expect(editable(event({ block }))).toEqual([true, true]);
      expect(editable(event({ block: { ...block, movable: false } }))).toEqual([false, false]);
      expect(editable(event())).toEqual([false, false]);
      expect((toFcEvent(event()) as Fc).classNames).toEqual([]);
      expect((toFcEvent(event({ block: { ...block, taskDone: true } })) as Fc).classNames).toEqual(['synap-block', 'synap-block--done']);
    });

    it('al soltarlo se guarda la hora nueva y se releen los eventos', async () => {
      const { view, store } = render([event({ block })]);
      const [from, to, revert] = [new Date('2027-01-16T16:00:00Z'), new Date('2027-01-16T17:30:00Z'), vi.fn()];
      actions.move.mockResolvedValue(true);
      await view.saveDragged({ start: from, end: to, extendedProps: { blockId: 'b1' } }, revert);
      expect(actions.move).toHaveBeenCalledWith('b1', from, to);
      expect(revert).not.toHaveBeenCalled();
      expect(store.refreshEvents).toHaveBeenCalled();
    });

    it('si no puede guardarse vuelve a donde estaba', async () => {
      const { view, store } = render([event({ block })]);
      const revert = vi.fn();
      actions.move.mockResolvedValue(false);
      await view.saveDragged({ start: new Date(start), end: null, extendedProps: { blockId: 'b1' } }, revert);
      expect(revert).toHaveBeenCalledOnce();
      expect(store.refreshEvents).toHaveBeenCalled();
    });

    it('el panel ofrece abrir, mover y quitar un bloque, y nada en un evento normal', async () => {
      const { fixture, view } = render([]);
      const labels = async (e: CalendarEventDto) => {
        view.selectedEvent.set(e);
        fixture.detectChanges();
        await fixture.whenStable();
        return fixture.debugElement.queryAll(By.css('.event-panel .actions button')).map((b) => b.nativeElement.textContent.trim());
      };
      expect(await labels(event({ block }))).toEqual(['Abrir tarea', 'Empezar pomodoro', 'Mover', 'Quitar']);
      expect(await labels(event({ block: { ...block, taskDone: true } }))).toEqual(['Abrir tarea', 'Mover', 'Quitar']);
      expect(await labels(event({ recurring: true, block: { ...block, movable: false } }))).toEqual(['Abrir tarea', 'Empezar pomodoro']);
      expect(await labels(event())).toEqual([]);
    });

    /** bloques-por-ambito 2.6 y 2.7. */
    describe('ratos de un elemento', () => {
      const areaBlock = { eventId: 'r1', areaId: 'uni', archived: false, movable: true };
      const rato = (over: Partial<CalendarEventDto> = {}) => event({ title: 'Universidad', areaBlock, ...over });

      it('se distinguen de los bloques de tarea y se arrastran; si falla al soltar, vuelve', async () => {
        const fc = toFcEvent(rato()) as Fc & { extendedProps: { blockId: string } };
        expect(fc.classNames).toEqual(['synap-area-block']);
        expect([fc.startEditable, fc.extendedProps.blockId]).toEqual([true, 'r1']);
        expect((toFcEvent(rato({ areaBlock: { ...areaBlock, movable: false } })) as Fc).startEditable).toBe(false);

        const { view } = render([rato()]);
        const revert = vi.fn();
        actions.move.mockResolvedValue(false);
        await view.saveDragged({ start: new Date(start), end: null, extendedProps: fc.extendedProps }, revert);
        expect(actions.move).toHaveBeenLastCalledWith('r1', new Date(start), expect.any(Date));
        expect(revert).toHaveBeenCalledOnce();
      });

      it('el panel ofrece abrirlo, moverlo, quitarlo y empezar, salvo si está archivado', async () => {
        const { fixture, view } = render([]);
        const labels = async (e: CalendarEventDto) => {
          view.selectedEvent.set(e);
          fixture.detectChanges();
          await fixture.whenStable();
          return fixture.debugElement.queryAll(By.css('.event-panel .actions button')).map((b) => b.nativeElement.textContent.trim());
        };
        expect(await labels(rato())).toEqual(['Abrir elemento', 'Empezar pomodoro', 'Mover', 'Quitar']);
        expect(await labels(rato({ areaBlock: { ...areaBlock, archived: true } }))).toEqual(['Abrir elemento', 'Mover', 'Quitar']);
        expect(await labels(rato({ recurring: true, areaBlock: { ...areaBlock, movable: false } }))).toEqual(['Abrir elemento', 'Empezar pomodoro']);
      });

      it('empezar un pomodoro lleva el elemento, sin tarea', async () => {
        const { fixture, view } = render([]);
        const open = vi.spyOn(TestBed.inject(FocusStore), 'open').mockImplementation(() => undefined);
        view.selectedEvent.set(rato());
        fixture.detectChanges();
        const start = fixture.debugElement.queryAll(By.css('.event-panel .actions button')).find((b) => b.nativeElement.textContent.includes('pomodoro'))!;
        start.nativeElement.click();
        expect(open).toHaveBeenCalledWith({ areaId: 'uni' });
        expect(view.selectedEvent()).toBeNull();
      });

      it('«Reservar» abre el diálogo con el ámbito del filtro, y solo está con un calendario activo', () => {
        const { fixture, view, store } = render([]);
        const reserve = () => fixture.debugElement.queryAll(By.css('.toolbar button')).find((b) => b.nativeElement.textContent.trim() === 'Reservar');
        const dialog = (view as unknown as { blockDialog(): { openReserveArea(target: object): void } }).blockDialog();
        const open = vi.spyOn(dialog, 'openReserveArea').mockImplementation(() => undefined);
        reserve()!.nativeElement.click();
        expect(open).toHaveBeenLastCalledWith({ id: null });
        (store as { area: unknown }).area = signal('uni');
        reserve()!.nativeElement.click();
        expect(open).toHaveBeenLastCalledWith({ id: 'uni' });
      });

      it('sin ningún calendario activo no se ofrece reservar', () => {
        const store = makeStoreSpy([{ ...calendarStub(), enabled: false }]);
        TestBed.configureTestingModule({
          imports: [CalendarViewComponent],
          providers: [provideRouter([]), { provide: CalendarStore, useValue: store }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
        });
        const fixture = TestBed.createComponent(CalendarViewComponent);
        vi.spyOn(fixture.componentInstance as unknown as { initCalendar(): void }, 'initCalendar').mockImplementation(() => undefined);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.toolbar').textContent).not.toContain('Reservar');
      });
    });

    /** sesiones-pomodoro 2.6. */
    it('empezar un pomodoro en un bloque lleva su tarea y cierra el panel', () => {
      const { view } = render([]);
      const open = vi.spyOn(TestBed.inject(FocusStore), 'open').mockImplementation(() => undefined);
      view.selectedEvent.set(event({ block }));
      (view as unknown as { startFocus(e: CalendarEventDto, b: typeof block): void }).startFocus(event({ block }), block);
      expect(open).toHaveBeenCalledWith({ taskId: block.taskId, taskTitle: event({ block }).title });
      expect(view.selectedEvent()).toBeNull();
    });
  });

  /** habitos-con-hora 2.4 y 2.5. */
  describe('hábitos', () => {
    const gym: HabitOccurrence = { habitId: 'gym', name: 'Gimnasio', icon: null, color: 'sky', day: '2027-01-14', startTime: '18:00', durationMinutes: 60, done: false, canMark: true };

    it('con hora va en su franja y sin ella es de todo el día; no se arrastra', () => {
      expect(toFcHabit(gym)).toMatchObject({
        start: new Date(2027, 0, 14, 18).toISOString(), end: new Date(2027, 0, 14, 19).toISOString(), allDay: false, editable: false, classNames: ['synap-habit'],
      });
      expect(toFcHabit({ ...gym, startTime: null, durationMinutes: null, done: true })).toMatchObject({
        start: '2027-01-14', allDay: true, editable: false, classNames: ['synap-habit', 'synap-habit--done'],
      });
    });

    it('el panel lo describe, lo marca y, si falla, lo dice; un día que no se admite no ofrece marcarlo', async () => {
      const store = makeStoreSpy([calendarStub()]);
      store.visibleHabits.set([gym]);
      TestBed.configureTestingModule({
        imports: [CalendarViewComponent],
        providers: [provideRouter([]), { provide: CalendarStore, useValue: store }, { provide: AreasStore, useValue: areasStub }, { provide: TimeBlockActions, useValue: actions }, { provide: CalendarService, useValue: {} }, MessageService],
      });
      const fixture = TestBed.createComponent(CalendarViewComponent);
      vi.spyOn(fixture.componentInstance as unknown as { initCalendar(): void }, 'initCalendar').mockImplementation(() => undefined);
      const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
      const panel = () => (fixture.nativeElement as HTMLElement).querySelector('.event-panel')!;
      const button = (label: string) => Array.from(panel().querySelectorAll('button')).find((b) => b.textContent!.trim() === label);

      fixture.componentInstance['habitKey'].set({ habitId: 'gym', day: gym.day });
      await settle();
      expect(panel().textContent).toMatch(/Gimnasio.*14 de enero de 2027 · 18:00 a 19:00.*sin cumplir/s);

      store.markHabit.mockRejectedValueOnce(new Error('No se pudo marcar el hábito.'));
      button('Marcar como cumplido')!.click();
      await settle();
      expect(store.markHabit).toHaveBeenCalledWith(gym, true);
      expect(panel().querySelector('[role=alert]')!.textContent).toContain('No se pudo marcar');
      expect(panel().textContent).toContain('sin cumplir');

      store.visibleHabits.set([{ ...gym, done: true, canMark: false }]);
      await settle();
      expect(panel().textContent).toContain('Hábito, cumplido');
      expect(button('Desmarcar')).toBeUndefined();
      expect(button('Ver hábitos')).toBeDefined();
    });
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
      expect(ev.extendedProps).toEqual({ taskId: 't1', taskColor: areaTone('green') });
    });

    it('marca las hechas como tachadas y las vencidas no hechas como resaltadas', () => {
      expect((toFcTask(task({ status: 'done', dueDate: '2026-11-01' }), '2026-12-01') as FcTask).classNames).toContain('synap-task--done');
      expect((toFcTask(task({ dueDate: '2026-11-01' }), '2026-12-01') as FcTask).classNames).toContain('synap-task--overdue');
    });
  });
});
