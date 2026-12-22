import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TaskSummary, compareTasks, isOverdue } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { TaskService } from '../../../core/services/api/task.service';
import { TaskTemplateService } from '../../../core/services/api/task-template.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AreaTasksStore } from './area-tasks.store';
import { AreasStore } from './areas.store';

const task = (id: string, extra: Partial<TaskSummary> = {}): TaskSummary => ({
  id, title: id, status: 'todo', priority: 'medium', dueDate: null, areaId: 'web', areaName: 'Web', areaColor: null,
  checklistDone: 0, checklistTotal: 0, createdAt: '2026-12-01T10:00:00', ...extra,
});

/** ambitos-y-tareas tarea 2.7: ordenación, vista recordada y cambio de estado. */
describe('AreaTasksStore', () => {
  let store: AreaTasksStore;
  let areaService: { tasks: ReturnType<typeof vi.fn> };
  let taskService: Record<'setStatus' | 'create' | 'get' | 'updateItem', ReturnType<typeof vi.fn>>;
  let templateService: { apply: ReturnType<typeof vi.fn> };
  let refreshCounters: ReturnType<typeof vi.fn>;
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    areaService = { tasks: vi.fn(() => of([task('a'), task('b', { status: 'done' })])) };
    taskService = { setStatus: vi.fn(), create: vi.fn(), get: vi.fn(), updateItem: vi.fn() };
    templateService = { apply: vi.fn(() => of(3)) };
    refreshCounters = vi.fn(() => Promise.resolve());
    notifications = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        AreaTasksStore,
        { provide: AreaService, useValue: areaService },
        { provide: TaskService, useValue: taskService }, { provide: TaskTemplateService, useValue: templateService },
        { provide: NotificationService, useValue: notifications },
        { provide: AreasStore, useValue: { refreshCounters } },
      ],
    });
    store = TestBed.inject(AreaTasksStore);
  });

  it('orders by due date with undated last, then by priority', () => {
    const tasks = [
      task('undated-high', { priority: 'high' }),
      task('late-low', { dueDate: '2026-12-20', priority: 'low' }),
      task('soon-low', { dueDate: '2026-12-10', priority: 'low' }),
      task('late-high', { dueDate: '2026-12-20', priority: 'high' }),
      task('undated-low', { priority: 'low' }),
    ];

    expect([...tasks].sort(compareTasks).map((t) => t.id)).toEqual([
      'soon-low', 'late-high', 'late-low', 'undated-high', 'undated-low',
    ]);
  });

  it('marks as overdue only a past due date on an unfinished task', () => {
    expect(isOverdue(task('x', { dueDate: '2026-12-02' }), '2026-12-03')).toBe(true);
    expect(isOverdue(task('x', { dueDate: '2026-12-03' }), '2026-12-03')).toBe(false);
    expect(isOverdue(task('x', { dueDate: '2026-12-02', status: 'done' }), '2026-12-03')).toBe(false);
    expect(isOverdue(task('x'), '2026-12-03')).toBe(false);
  });

  it('usa una plantilla en el elemento, avisa de cuántas creó y recarga lista y contadores', async () => {
    await store.load('web');
    areaService.tasks.mockClear();

    await store.applyTemplate('viaje', '2027-03-10');

    expect(templateService.apply).toHaveBeenCalledWith('viaje', 'web', '2027-03-10');
    expect(notifications.success).toHaveBeenCalledWith('Se han creado 3 tareas');
    expect(areaService.tasks).toHaveBeenCalledOnce();
    expect(refreshCounters).toHaveBeenCalledOnce();
  });

  it('si la plantilla falla, lanza el mensaje y no recarga nada', async () => {
    await store.load('web');
    areaService.tasks.mockClear();
    templateService.apply.mockReturnValue(throwError(() => new Error('x')));

    await expect(store.applyTemplate('viaje', '2027-03-10')).rejects.toThrow('No se pudieron crear las tareas.');
    expect(areaService.tasks).not.toHaveBeenCalled();
    expect(notifications.success).not.toHaveBeenCalled();
  });

  it('groups the loaded tasks by status', async () => {
    await store.load('web');

    expect(store.groups().todo.map((t) => t.id)).toEqual(['a']);
    expect(store.groups().done.map((t) => t.id)).toEqual(['b']);
  });

  it('remembers the chosen view on this device', () => {
    store.setView('board');

    expect(localStorage.getItem('tasks_view')).toBe('board');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        AreaTasksStore,
        { provide: AreaService, useValue: areaService },
        { provide: TaskService, useValue: taskService }, { provide: TaskTemplateService, useValue: templateService },
        { provide: NotificationService, useValue: notifications },
        { provide: AreasStore, useValue: { refreshCounters: vi.fn() } },
      ],
    });
    expect(TestBed.inject(AreaTasksStore).view()).toBe('board');
  });

  it('asks for descendants when the option is on', async () => {
    await store.load('acme');
    await store.setIncludeDescendants(true);

    expect(areaService.tasks).toHaveBeenLastCalledWith('acme', true);
  });

  it('moves a task between columns and tells how many reminders were cancelled', async () => {
    await store.load('web');
    taskService.setStatus.mockReturnValue(of({ status: 'done', cancelledReminders: 2 }));

    await store.setStatus('a', 'done');

    expect(store.groups().done.map((t) => t.id)).toEqual(['a', 'b']);
    expect(notifications.success).toHaveBeenCalledWith('Tarea hecha', 'Se cancelaron 2 recordatorios pendientes.');
  });

  it('avisa de un cambio guardado solo cuando el servidor lo confirma (objetivos-en-ambitos 2.5)', async () => {
    await store.load('web');
    taskService.setStatus.mockReturnValueOnce(throwError(() => new Error('sin red')));
    await store.setStatus('a', 'done');
    expect(store.savedChanges()).toBe(0);

    taskService.setStatus.mockReturnValueOnce(of({ status: 'done', cancelledReminders: 0 }));
    await store.setStatus('a', 'done');
    expect(store.savedChanges()).toBe(1);
  });

  it('completing a monthly task warns of the next date and shows the new one without reloading (tareas-recurrentes 2.4)', async () => {
    areaService.tasks.mockReturnValue(of([task('m', { dueDate: '2026-12-05', recurrence: 'monthly:5', checklistDone: 3, checklistTotal: 3 })]));
    await store.load('web');
    areaService.tasks.mockClear();
    taskService.setStatus.mockReturnValue(of({ status: 'done', cancelledReminders: 0, nextOccurrence: { id: 'm2', dueDate: '2027-01-05' } }));

    await store.setStatus('m', 'done');

    expect(areaService.tasks).not.toHaveBeenCalled();
    const next = store.tasks().find((t) => t.id === 'm2')!;
    expect(next).toMatchObject({ status: 'todo', dueDate: '2027-01-05', recurrence: 'monthly:5', checklistDone: 0, checklistTotal: 3 });
    expect(store.tasks().find((t) => t.id === 'm')!.recurrence).toBeNull();
    expect(notifications.success).toHaveBeenCalledWith('Tarea hecha', expect.stringContaining('La siguiente vence el 5 ene'));
  });

  it('puts the task back when the server refuses the change', async () => {
    await store.load('web');
    taskService.setStatus.mockReturnValue(throwError(() => new Error('nope')));

    await store.setStatus('a', 'inProgress');

    expect(store.groups().todo.map((t) => t.id)).toEqual(['a']);
    expect(notifications.error).toHaveBeenCalled();
  });

  it('creates a task with its checklist and reloads the list (crear-tarea-con-checklist 2.1)', async () => {
    await store.load('web');
    taskService.create.mockReturnValue(of('t1'));
    const input = { title: 'Preparar viaje', priority: 'high' as const, checklist: ['reservar hotel', 'sacar billetes'] };

    await store.create(input);

    expect(taskService.create).toHaveBeenCalledWith('web', input);
    expect(areaService.tasks).toHaveBeenCalledTimes(2);
  });

  it('rethrows when creating fails so the form keeps what was typed', async () => {
    await store.load('web');
    taskService.create.mockReturnValue(throwError(() => new Error('nope')));

    await expect(store.create({ title: 'X', checklist: ['a'] })).rejects.toThrow('nope');
    expect(notifications.error).toHaveBeenCalled();
  });

  describe('checklist en la lista (tarea 2.13)', () => {
    const items = [
      { id: 'i1', text: 'Uno', done: false, position: 0 },
      { id: 'i2', text: 'Dos', done: false, position: 1 },
      { id: 'i3', text: 'Tres', done: false, position: 2 },
    ];

    beforeEach(async () => {
      areaService.tasks.mockReturnValue(of([task('a', { checklistTotal: 3 })]));
      taskService.get.mockReturnValue(of({ id: 'a', checklist: items }));
      await store.load('web');
      await store.loadChecklist('a');
    });

    it('loads the checklist once', async () => {
      await store.loadChecklist('a');

      expect(taskService.get).toHaveBeenCalledTimes(1);
      expect(store.checklists()['a'].map((i) => i.text)).toEqual(['Uno', 'Dos', 'Tres']);
    });

    it('marks an item and updates the row progress without touching the status', async () => {
      taskService.updateItem.mockReturnValue(of({ items: items.map((i) => (i.id === 'i1' ? { ...i, done: true } : i)), done: 1, total: 3 }));

      await store.toggleItem('a', 'i1', true);

      expect(taskService.updateItem).toHaveBeenCalledWith('a', 'i1', { done: true });
      expect(store.checklists()['a'][0].done).toBe(true);
      expect(store.tasks()[0]).toMatchObject({ checklistDone: 1, checklistTotal: 3, status: 'todo' });
    });

    it('undoes the mark and warns when the server refuses it', async () => {
      taskService.updateItem.mockReturnValue(throwError(() => new Error('nope')));

      await store.toggleItem('a', 'i1', true);

      expect(store.checklists()['a'][0].done).toBe(false);
      expect(store.tasks()[0].checklistDone).toBe(0);
      expect(notifications.error).toHaveBeenCalled();
    });
  });
});
