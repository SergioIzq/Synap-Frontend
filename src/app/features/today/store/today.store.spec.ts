import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { TODAY_AREA_KEY, TodayStore } from './today.store';
import { TodayService } from '../../../core/services/api/today.service';
import { NotificationService } from "../../../core/services/notification.service";
import { TaskService } from '../../../core/services/api/task.service';
import { HabitService } from '../../../core/services/api/habit.service';
import { TodayView, nextDayIso } from '../../../core/models';

const emptySection = { items: [], total: 0 };

const view = (over: Partial<TodayView> = {}): TodayView => ({
  date: '2026-12-13',
  areaId: null,
  overdue: emptySection,
  events: emptySection,
  calendar: null,
  dueToday: emptySection,
  inProgress: emptySection,
  reminders: emptySection,
  resurfacedNote: null,
  ...over,
});

describe('TodayStore', () => {
  let store: TodayStore;
  const notifications = { success: vi.fn() };
  let service: { get: ReturnType<typeof vi.fn> };
  let habits: { setDay: ReturnType<typeof vi.fn> };
  let tasks: { setStatus: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  function create(): TodayStore {
    TestBed.configureTestingModule({
      providers: [
        TodayStore,
        { provide: TodayService, useValue: service },
        { provide: TaskService, useValue: tasks },
        { provide: HabitService, useValue: habits },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    return TestBed.inject(TodayStore);
  }

  beforeEach(() => {
    localStorage.removeItem(TODAY_AREA_KEY);
    service = { get: vi.fn(() => of(view())) };
    habits = { setDay: vi.fn() };
    tasks = { setStatus: vi.fn(() => of({ status: 'done', cancelledReminders: 1 })), get: vi.fn(), update: vi.fn() };
  });

  it('carga «Hoy» sin filtro y detecta el día vacío', async () => {
    store = create();
    await store.load();

    expect(service.get).toHaveBeenCalledWith(null);
    expect(store.empty()).toBe(true);
  });

  /** specs/vista-hoy «Filtro recordado». */
  it('envía el ámbito elegido y lo recuerda en este dispositivo', async () => {
    store = create();
    await store.setArea('uni');

    expect(service.get).toHaveBeenLastCalledWith('uni');
    expect(localStorage.getItem(TODAY_AREA_KEY)).toBe('uni');

    TestBed.resetTestingModule();
    const reloaded = create();
    await reloaded.load();
    expect(service.get).toHaveBeenLastCalledWith('uni');
  });

  it('volver a «Todos» olvida el ámbito', async () => {
    localStorage.setItem(TODAY_AREA_KEY, 'uni');
    store = create();
    await store.setArea(null);

    expect(localStorage.getItem(TODAY_AREA_KEY)).toBeNull();
    expect(service.get).toHaveBeenLastCalledWith(null);
  });

  it('un ámbito recordado que ya no existe vuelve a «Todos»', async () => {
    localStorage.setItem(TODAY_AREA_KEY, 'borrado');
    service.get.mockImplementation((area: string | null) =>
      area ? throwError(() => new HttpErrorResponse({ status: 404 })) : of(view()),
    );
    store = create();
    await store.load();

    expect(store.area()).toBeNull();
    expect(store.error()).toBeNull();
    expect(store.view()).not.toBeNull();
  });

  /** specs/vista-hoy «Marcar un hábito desde Hoy». */
  it('marcar un hábito lo actualiza con la racha de la respuesta, sin recargar', async () => {
    const habit = { id: 'h1', name: 'Leer', icon: null, color: null, doneToday: false, currentStreak: 2 };
    service.get.mockReturnValue(of(view({ habits: { items: [habit], total: 1 } })));
    habits.setDay.mockReturnValue(of({ ...habit, doneToday: true, currentStreak: 3 }));
    store = create();
    await store.load();

    await store.toggleHabit('h1', true);

    expect(habits.setDay).toHaveBeenCalledWith('h1', '2026-12-13', true);
    expect(store.view()?.habits?.items[0]).toEqual(expect.objectContaining({ doneToday: true, currentStreak: 3 }));
    expect(service.get).toHaveBeenCalledTimes(1);
    expect(store.busy().size).toBe(0);
  });

  it('un día solo con hábitos no está vacío', async () => {
    const habit = { id: 'h1', name: 'Leer', icon: null, color: null, doneToday: false, currentStreak: 0 };
    service.get.mockReturnValue(of(view({ habits: { items: [habit], total: 1 } })));
    store = create();
    await store.load();

    expect(store.empty()).toBe(false);
  });

  /** specs/vista-hoy «Completar desde Hoy». */
  it('completar cambia el estado y recarga la vista', async () => {
    store = create();
    await store.load();
    await store.complete('task-1');

    expect(tasks.setStatus).toHaveBeenCalledWith('task-1', 'done');
    expect(service.get).toHaveBeenCalledTimes(2);
    expect(store.busy().size).toBe(0);
  });

  /** specs/vista-hoy «Para mañana». */
  it('«Para mañana» guarda la tarea con la fecha del día siguiente sin perder la descripción', async () => {
    tasks.get.mockReturnValue(of({ id: 'task-1', title: 'Entregar', description: 'Detalle', status: 'todo', priority: 'high', dueDate: '2026-12-10' }));
    tasks.update.mockReturnValue(of({ status: 'todo', cancelledReminders: 0 }));
    store = create();
    await store.load();
    await store.postpone('task-1');

    expect(tasks.update).toHaveBeenCalledWith('task-1', {
      title: 'Entregar', description: 'Detalle', status: 'todo', priority: 'high', dueDate: '2026-12-14',
    });
    expect(service.get).toHaveBeenCalledTimes(2);
  });

  /** tareas-recurrentes: el PUT reemplaza todos los campos y no debe perder la repetición. */
  it('«Para mañana» conserva la repetición y la duración estimada', async () => {
    tasks.get.mockReturnValue(of({ id: 'task-1', title: 'Regar', description: null, status: 'todo', priority: 'medium', dueDate: '2026-12-10', recurrence: 'daily', estimatedMinutes: 45 }));
    tasks.update.mockReturnValue(of({ status: 'todo', cancelledReminders: 0 }));
    store = create();
    await store.load();
    await store.postpone('task-1');

    expect(tasks.update).toHaveBeenCalledWith('task-1', expect.objectContaining({ recurrence: 'daily', estimatedMinutes: 45 }));
  });

  it('completar una tarea que se repite avisa de cuándo vence la siguiente', async () => {
    tasks.setStatus.mockReturnValue(of({ status: 'done', cancelledReminders: 0, nextOccurrence: { id: 'task-2', dueDate: '2026-12-21' } }));
    store = create();
    await store.load();
    await store.complete('task-1');

    expect(notifications.success).toHaveBeenCalledWith('Tarea hecha', expect.stringContaining('La siguiente vence el 21 dic'));
  });

  it('una acción que falla deja el error y libera la tarea', async () => {
    tasks.setStatus.mockReturnValue(throwError(() => new Error('network')));
    store = create();
    await store.load();
    await store.complete('task-1');

    expect(store.error()).toBe('No se pudo completar la tarea.');
    expect(store.busy().size).toBe(0);
  });

  it('nextDayIso cruza meses y años', () => {
    expect(nextDayIso('2026-12-31')).toBe('2027-01-01');
    expect(nextDayIso('2027-02-28')).toBe('2027-03-01');
  });
});
