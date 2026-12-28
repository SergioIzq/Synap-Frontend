import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { HabitsStore } from './habits.store';
import { HabitService } from '../../../core/services/api/habit.service';
import { Habit } from '../../../core/models';

const habit = (id: string, over: Partial<Habit> = {}): Habit => ({
  id,
  name: `Hábito ${id}`,
  icon: null,
  color: null,
  frequency: 'daily',
  startTime: null,
  durationMinutes: null,
  days: [0, 1, 2, 3, 4, 5, 6],
  createdOn: '2026-12-01',
  archivedAt: null,
  scheduledToday: true,
  doneToday: false,
  currentStreak: 0,
  bestStreak: 0,
  completionRate: null,
  checks: [],
  ...over,
});

const apiError = (message: string) => new HttpErrorResponse({ status: 400, error: { error: { message } } });

/** habitos 2.2 - specs/habitos. */
describe('HabitsStore', () => {
  let store: HabitsStore;
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      list: vi.fn((archived?: boolean) =>
        of(archived
          ? { date: '2026-12-17', items: [habit('a', { archivedAt: 'x' })] }
          : { date: '2026-12-17', items: [habit('h1'), habit('h2')] }),
      ),
      create: vi.fn(() => of(habit('h3'))),
      update: vi.fn(() => of(habit('h1', { name: 'Leer' }))),
      setDay: vi.fn(() => of(habit('h1', { doneToday: true, currentStreak: 1, checks: ['2026-12-17'] }))),
      archive: vi.fn(() => of(habit('h2', { archivedAt: '2026-12-17T10:00:00' }))),
      restore: vi.fn(() => of(habit('a'))),
      delete: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({ providers: [HabitsStore, { provide: HabitService, useValue: service }] });
    store = TestBed.inject(HabitsStore);
  });

  it('carga los hábitos y el día local', async () => {
    await store.load();

    expect(store.today()).toBe('2026-12-17');
    expect(store.habits().map((h) => h.id)).toEqual(['h1', 'h2']);
    expect(store.loaded()).toBe(true);
  });

  it('marcar un día sustituye el hábito con sus estadísticas nuevas', async () => {
    await store.load();

    await store.setDay(store.habits()[0], '2026-12-17', true);

    expect(service['setDay']).toHaveBeenCalledWith('h1', '2026-12-17', true);
    expect(store.habits()[0]).toEqual(expect.objectContaining({ doneToday: true, currentStreak: 1 }));
    expect(store.busy().size).toBe(0);
  });

  it('crear añade al final y editar sustituye', async () => {
    await store.load();

    await store.create({ name: 'Meditar', icon: null, color: null, days: null, startTime: null, durationMinutes: null });
    await store.update('h1', { name: 'Leer', icon: null, color: null, days: null, startTime: null, durationMinutes: null });

    expect(store.habits().map((h) => h.id)).toEqual(['h1', 'h2', 'h3']);
    expect(store.habits()[0].name).toBe('Leer');
  });

  it('un alta rechazada lanza el mensaje de la API', async () => {
    service['create'].mockReturnValue(throwError(() => apiError('Elige al menos un día de la semana.')));

    await expect(store.create({ name: 'X', icon: null, color: null, days: [], startTime: null, durationMinutes: null })).rejects.toThrow('Elige al menos un día de la semana.');
  });

  it('archivar lo pasa a archivados, restaurar lo devuelve y borrar lo quita', async () => {
    await store.load();
    await store.loadArchived();

    await store.archive(store.habits()[1]);
    expect(store.habits().map((h) => h.id)).toEqual(['h1']);
    expect(store.archived().map((h) => h.id)).toEqual(['a', 'h2']);

    await store.restore(store.archived()[0]);
    expect(store.habits().map((h) => h.id)).toEqual(['h1', 'a']);

    await store.remove(store.habits()[0]);
    expect(service['delete']).toHaveBeenCalledWith('h1');
    expect(store.habits().map((h) => h.id)).toEqual(['a']);
  });

  it('un marcado que falla deja el error', async () => {
    service['setDay'].mockReturnValue(throwError(() => apiError('Ese día no está programado para este hábito.')));
    await store.load();

    await store.setDay(store.habits()[0], '2026-12-16', true);

    expect(store.error()).toBe('Ese día no está programado para este hábito.');
    expect(store.habits()[0].doneToday).toBe(false);
  });
});
