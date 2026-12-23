import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { Goal } from '../../../core/models';
import { GoalService } from '../../../core/services/api/goal.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AreaGoalsStore } from './area-goals.store';

const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({
  id, title: id, description: null, targetDate: null, measure: 'tasks', startValue: null, currentValue: null, targetValue: null,
  unit: null, progress: 0, tasksDone: 0, tasksTotal: 0, tasks: [], achievedAt: null, kashGoalId: null, kashSyncedAt: null, ...extra,
});

const rejected = (message: string) => throwError(() => new HttpErrorResponse({ status: 400, error: { error: { message } } }));

/** objetivos-en-ambitos 2.2 y 2.5. */
describe('AreaGoalsStore', () => {
  let store: AreaGoalsStore;
  let service: Record<'list' | 'create' | 'update' | 'setValue' | 'setAchieved' | 'delete' | 'syncKash' | 'unlinkKash', ReturnType<typeof vi.fn>>;
  let notifications: { error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    service = {
      list: vi.fn(() => of([goal('a'), goal('b', { achievedAt: '2026-12-01T10:00:00Z' })])),
      create: vi.fn(() => of('c')),
      update: vi.fn(() => of(undefined)),
      setValue: vi.fn(() => of(undefined)),
      setAchieved: vi.fn(() => of(undefined)),
      delete: vi.fn(() => of(undefined)),
      syncKash: vi.fn(() => of({ status: 'ok', missing: [] })),
      unlinkKash: vi.fn(() => of(undefined)),
    };
    notifications = { error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        AreaGoalsStore,
        { provide: GoalService, useValue: service },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    store = TestBed.inject(AreaGoalsStore);
  });

  it('separa los conseguidos de los que faltan', async () => {
    await store.load('web');

    expect(store.open().map((g) => g.id)).toEqual(['a']);
    expect(store.achieved().map((g) => g.id)).toEqual(['b']);
  });

  it('cada cambio vuelve a leer la lista del elemento', async () => {
    await store.load('web');
    await store.create('tasks', { title: 'c' });
    await store.update('a', { title: 'a2' });
    expect(await store.setValue('a', 5)).toBe(true);
    await store.setAchieved('a', true);
    await store.delete('a');

    expect(service.create).toHaveBeenCalledWith('web', 'tasks', { title: 'c' });
    expect(service.list).toHaveBeenCalledTimes(6);
    expect(store.busy()).toBeNull();
  });

  it('crear lanza el mensaje del servidor; cambiar el valor avisa y devuelve false', async () => {
    await store.load('web');
    service.create.mockReturnValue(rejected('El título del objetivo no puede estar vacío.'));
    service.setValue.mockReturnValue(rejected('Los valores admiten 2 decimales.'));

    await expect(store.create('tasks', { title: '' })).rejects.toThrow('El título del objetivo no puede estar vacío.');
    expect(await store.setValue('a', 1.234)).toBe(false);
    expect(notifications.error).toHaveBeenCalledWith('Los valores admiten 2 decimales.');
    expect(service.list).toHaveBeenCalledTimes(1);
  });

  it('un cambio de tareas solo recarga si algún objetivo se mide por tareas', async () => {
    await store.load('web');
    await store.refreshForTasks();
    expect(service.list).toHaveBeenCalledTimes(2);

    service.list.mockReturnValue(of([goal('v', { measure: 'value' })]));
    await store.load('app');
    await store.refreshForTasks();
    expect(service.list).toHaveBeenCalledTimes(3);
  });

  it('una lectura anterior más lenta no pisa la del elemento actual', async () => {
    const slow = new Subject<Goal[]>();
    service.list.mockReturnValueOnce(slow).mockReturnValueOnce(of([goal('nuevo')]));

    const first = store.load('web');
    await store.load('app');
    slow.next([goal('viejo')]);
    slow.complete();
    await first;

    expect(store.open().map((g) => g.id)).toEqual(['nuevo']);
  });

  it('al abrir enseña lo guardado, trae de Kash los vinculados y vuelve a leer; un cambio no lo repite', async () => {
    const sync = new Subject<{ status: string; missing: string[] }>();
    service.syncKash.mockReturnValue(sync);
    service.list
      .mockReturnValueOnce(of([goal('k', { measure: 'value', kashGoalId: 'japon', progress: 25 })]))
      .mockReturnValue(of([goal('k', { measure: 'value', kashGoalId: 'japon', progress: 50 })]));

    const loading = store.load('web');
    await Promise.resolve();
    await Promise.resolve();
    expect(store.open()[0].progress).toBe(25);

    sync.next({ status: 'ok', missing: ['k'] });
    sync.complete();
    await loading;
    expect(store.open()[0].progress).toBe(50);
    expect(store.missingInKash().has('k')).toBe(true);

    await store.update('k', { title: 'k2' });
    expect(service.syncKash).toHaveBeenCalledTimes(1);
  });

  it('si Kash no contesta se queda lo guardado, sin avisar ni darlo por borrado', async () => {
    service.list.mockReturnValue(of([goal('k', { measure: 'value', kashGoalId: 'japon', progress: 25 })]));
    service.syncKash.mockReturnValue(of({ status: 'unavailable', missing: [] }));
    await store.load('web');
    service.syncKash.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await store.load('web');

    expect(store.open()[0].progress).toBe(25);
    expect(store.missingInKash().size).toBe(0);
    expect(store.error()).toBeNull();
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('sin objetivos vinculados pendientes no pregunta a Kash', async () => {
    service.list.mockReturnValue(of([goal('a'), goal('b', { kashGoalId: 'japon', achievedAt: '2026-12-01T10:00:00Z' })]));
    await store.load('web');
    expect(service.syncKash).not.toHaveBeenCalled();
  });

  it('si no se puede leer, lo dice en vez de parecer vacío', async () => {
    service.list.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await store.load('web');

    expect(store.loaded()).toBe(false);
    expect(store.error()).toBe('No se pudieron cargar los objetivos.');
  });
});
