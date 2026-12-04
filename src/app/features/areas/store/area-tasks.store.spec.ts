import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TaskSummary, compareTasks, isOverdue } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { TaskService } from '../../../core/services/api/task.service';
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
  let taskService: { setStatus: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    areaService = { tasks: vi.fn(() => of([task('a'), task('b', { status: 'done' })])) };
    taskService = { setStatus: vi.fn(), create: vi.fn() };
    notifications = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        AreaTasksStore,
        { provide: AreaService, useValue: areaService },
        { provide: TaskService, useValue: taskService },
        { provide: NotificationService, useValue: notifications },
        { provide: AreasStore, useValue: { refreshCounters: vi.fn(() => Promise.resolve()) } },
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
        { provide: TaskService, useValue: taskService },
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

  it('puts the task back when the server refuses the change', async () => {
    await store.load('web');
    taskService.setStatus.mockReturnValue(throwError(() => new Error('nope')));

    await store.setStatus('a', 'inProgress');

    expect(store.groups().todo.map((t) => t.id)).toEqual(['a']);
    expect(notifications.error).toHaveBeenCalled();
  });
});
