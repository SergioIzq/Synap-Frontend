import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ReviewStore } from './review.store';
import { InboxStore } from './inbox.store';
import { InboxService } from '../../../core/services/api/inbox.service';
import { NoteService } from '../../../core/services/api/note.service';
import { TaskService } from '../../../core/services/api/task.service';
import { NotificationService } from '../../../core/services/notification.service';
import { InboxCountStore } from '../../../core/stores/inbox-count.store';
import { ReviewView } from '../../../core/models';

const empty = { items: [], total: 0 };

const view = (over: Partial<ReviewView> = {}): ReviewView => ({
  date: '2026-12-20',
  lastCompletedAt: null,
  inbox: { items: [], total: 3 },
  overdue: empty,
  upcoming: empty,
  notes: empty,
  ...over,
});

/** bandeja-y-revision-semanal 2.4 - specs/revision-semanal. */
describe('ReviewStore', () => {
  let store: ReviewStore;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let tasks: Record<string, ReturnType<typeof vi.fn>>;
  let notes: { setStatus: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    service = {
      review: vi.fn(() => of(view())),
      reviewMoney: vi.fn(() => of({ status: 'not_connected' })),
      completeReview: vi.fn(() => of('2026-12-20T17:00:00')),
    };
    tasks = {
      setStatus: vi.fn(() => of({ status: 'done', cancelledReminders: 0 })),
      get: vi.fn(() => of({ title: 'T', description: null, status: 'todo', priority: 'medium', recurrence: null, estimatedMinutes: 45 })),
      update: vi.fn(() => of({ status: 'todo', cancelledReminders: 0 })),
    };
    notes = { setStatus: vi.fn(() => of(undefined)) };
    TestBed.configureTestingModule({
      providers: [
        ReviewStore,
        InboxStore,
        InboxCountStore,
        { provide: InboxService, useValue: service },
        { provide: TaskService, useValue: tasks },
        { provide: NoteService, useValue: notes },
        { provide: NotificationService, useValue: { success: vi.fn(), info: vi.fn() } },
      ],
    });
    store = TestBed.inject(ReviewStore);
  });

  it('carga la revisión y pasa la bandeja a su store y al contador', async () => {
    await store.load();

    expect(store.view()?.date).toBe('2026-12-20');
    expect(TestBed.inject(InboxStore).total()).toBe(3);
    expect(TestBed.inject(InboxCountStore).count()).toBe(3);
  });

  it('avanza y retrocede sin salirse de los cuatro pasos', () => {
    store.previous();
    expect(store.step()).toBe(0);

    for (let i = 0; i < 6; i++) store.next();
    expect(store.step()).toBe(3);

    store.previous();
    expect(store.step()).toBe(2);
  });

  it('«Para mañana» pone la fecha del día siguiente al de la revisión y recarga', async () => {
    await store.load();

    await store.postpone('t1');

    expect(tasks['update']).toHaveBeenCalledWith('t1', expect.objectContaining({ dueDate: '2026-12-21', estimatedMinutes: 45 }));
    expect(service['review']).toHaveBeenCalledTimes(2);
  });

  it('cambia el estado de una nota', async () => {
    await store.load();

    await store.setNoteStatus('n1', 'completed');

    expect(notes.setStatus).toHaveBeenCalledWith('n1', 'completed');
  });

  /** specs/revision-semanal «Completada con pasos pendientes». */
  it('completar registra la revisión aunque queden pasos', async () => {
    await store.load();

    expect(await store.finish()).toBe(true);

    expect(store.view()?.lastCompletedAt).toBe('2026-12-20T17:00:00');
  });

  /** dinero-en-revision-semanal 2.1. */
  it('con Kash conectado hay un quinto paso, y sin él no', async () => {
    await store.loadMoney();
    expect(store.steps()).toHaveLength(4);

    service['reviewMoney'].mockReturnValue(of({ status: 'ok' }));
    await store.loadMoney();
    for (let i = 0; i < 6; i++) store.next();
    expect(store.steps()[store.step()]).toBe('money');

    // Si al reintentar ya no hay conexión, se vuelve al último paso que queda.
    service['reviewMoney'].mockReturnValue(of({ status: 'not_connected' }));
    await store.loadMoney();
    expect(store.steps()[store.step()]).toBe('notes');
  });

  it('un fallo deja el paso para reintentar; una API sin él, la revisión de siempre', async () => {
    service['reviewMoney'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await store.loadMoney();
    expect(store.money()?.status).toBe('unavailable');
    expect(store.steps()).toHaveLength(5);

    service['reviewMoney'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await store.loadMoney();
    expect(store.steps()).toHaveLength(4);
  });

  it('reset vuelve al primer paso', () => {
    store.next();
    store.reset();

    expect(store.step()).toBe(0);
    expect(store.view()).toBeNull();
  });
});
