import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CalendarStore, taskDayRange } from './calendar.store';
import { CalendarService } from '../services/calendar.service';
import { CalendarDto, CalendarEventDto } from '../services/calendar.models';
import { TaskService } from '../../../core/services/api/task.service';
import { TaskSummary } from '../../../core/models';

const mockTask = (over: Partial<TaskSummary> = {}): TaskSummary => ({
  id: 'task-1', title: 'Entregar práctica 2', status: 'todo', priority: 'high', dueDate: '2026-12-15',
  areaId: 'area-1', areaName: 'Cálculo', areaColor: 'green', checklistDone: 0, checklistTotal: 0,
  ...over,
} as TaskSummary);

const mockCalendar = (): CalendarDto => ({
  id: 'cal-1', name: 'Personal', color: '#3b82f6', scope: 'personal', enabled: true, lastSyncedAt: null,
});

const mockEvent = (): CalendarEventDto => ({
  id: 'evt-1', calendarId: 'cal-1', title: 'Daily', start: '2026-11-14T09:00:00Z',
  end: '2026-11-14T10:00:00Z', allDay: false, date: null, location: null,
  description: null, recurring: false, color: '#3b82f6', scope: 'personal',
});

function mockService() {
  return {
    listCalendars: vi.fn(),
    listEvents: vi.fn(),
    requestSync: vi.fn(),
    patchCalendar: vi.fn(),
  };
}

describe('CalendarStore', () => {
  let store: CalendarStore;
  let service: ReturnType<typeof mockService>;
  let taskService: { byDueDate: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.removeItem('calendar_show_tasks');
    service = mockService();
    taskService = { byDueDate: vi.fn(() => of([])) };
    TestBed.configureTestingModule({
      providers: [
        CalendarStore,
        { provide: CalendarService, useValue: service },
        { provide: TaskService, useValue: taskService },
      ],
    });
    store = TestBed.inject(CalendarStore);
    store.reset();
  });

  it('loadCalendars sets calendars on success', async () => {
    service.listCalendars.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { calendars: [mockCalendar()] } }),
    );
    await store.loadCalendars();
    expect(store.calendars().length).toBe(1);
    expect(store.hasCalendar()).toBe(true);
  });

  it('loadCalendars sets error on failure', async () => {
    service.listCalendars.mockReturnValue(throwError(() => new Error('network')));
    await store.loadCalendars();
    expect(store.error()).toBeTruthy();
  });

  it('visibleEvents filters by scope', async () => {
    const workEvent: CalendarEventDto = { ...mockEvent(), id: 'evt-2', scope: 'work' };
    service.listCalendars.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { calendars: [mockCalendar()] } }),
    );
    service.listEvents.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { events: [mockEvent(), workEvent] } }),
    );

    await store.loadCalendars();
    await store.loadEvents(new Date(), new Date());

    store.setScope('work');
    expect(store.visibleEvents().every((e) => e.scope === 'work')).toBe(true);

    store.setScope('personal');
    expect(store.visibleEvents().every((e) => e.scope === 'personal')).toBe(true);

    store.setScope('all');
    expect(store.visibleEvents().length).toBe(2);
  });

  it('visibleEvents filters out hidden calendars', async () => {
    service.listCalendars.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { calendars: [mockCalendar()] } }),
    );
    service.listEvents.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { events: [mockEvent()] } }),
    );
    await store.loadCalendars();
    await store.loadEvents(new Date(), new Date());

    store.toggleCalendarVisibility('cal-1');
    expect(store.visibleEvents().length).toBe(0);

    store.toggleCalendarVisibility('cal-1');
    expect(store.visibleEvents().length).toBe(1);
  });

  it('requestSync reloads events and calendars', async () => {
    service.requestSync.mockReturnValue(of(undefined));
    service.listCalendars.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { calendars: [mockCalendar()] } }),
    );
    service.listEvents.mockReturnValue(
      of({ isSuccess: true, isFailure: false, value: { events: [] } }),
    );

    // Prime a range so loadEvents is called
    (store as unknown as { _range: { set: (v: unknown) => void } })['_range'].set({
      from: new Date(),
      to: new Date(),
    });

    await store.requestSync();
    expect(service.requestSync).toHaveBeenCalled();
    expect(service.listCalendars).toHaveBeenCalled();
  });

  /** specs/tareas «Tareas con fecha límite en la vista Calendario». */
  describe('tareas', () => {
    beforeEach(() => {
      service.listEvents.mockReturnValue(of({ isSuccess: true, isFailure: false, value: { events: [mockEvent()] } }));
    });

    it('pide las tareas del rango visible, cuyo final es exclusivo', async () => {
      taskService.byDueDate.mockReturnValue(of([mockTask()]));
      await store.loadEvents(new Date(2026, 11, 14), new Date(2026, 11, 21));

      expect(taskService.byDueDate).toHaveBeenCalledWith('2026-12-14', '2026-12-20');
      expect(store.visibleTasks().map((t) => t.id)).toEqual(['task-1']);
    });

    it('recorta el intervalo a 62 días', () => {
      expect(taskDayRange(new Date(2026, 0, 1), new Date(2026, 5, 1))).toEqual({ from: '2026-01-01', to: '2026-03-03' });
    });

    it('el selector Personal · Trabajo no afecta a las tareas', async () => {
      taskService.byDueDate.mockReturnValue(of([mockTask()]));
      await store.loadEvents(new Date(2026, 11, 14), new Date(2026, 11, 21));

      store.setScope('work');
      expect(store.visibleTasks().length).toBe(1);
    });

    it('«Mostrar tareas» las oculta y se recuerda en localStorage', async () => {
      taskService.byDueDate.mockReturnValue(of([mockTask()]));
      await store.loadEvents(new Date(2026, 11, 14), new Date(2026, 11, 21));

      store.setShowTasks(false);
      expect(store.visibleTasks()).toEqual([]);
      expect(store.tasks().length).toBe(1);
      expect(localStorage.getItem('calendar_show_tasks')).toBe('false');
      expect(store.events().length).toBe(1);
    });

    it('si fallan las tareas, los eventos se cargan igual', async () => {
      taskService.byDueDate.mockReturnValue(throwError(() => new Error('network')));
      await store.loadEvents(new Date(2026, 11, 14), new Date(2026, 11, 21));

      expect(store.events().length).toBe(1);
      expect(store.tasks()).toEqual([]);
    });
  });
});
