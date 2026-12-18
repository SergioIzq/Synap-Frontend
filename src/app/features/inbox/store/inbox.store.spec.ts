import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { InboxStore } from './inbox.store';
import { InboxService } from '../../../core/services/api/inbox.service';
import { NoteService } from '../../../core/services/api/note.service';
import { TaskService } from '../../../core/services/api/task.service';
import { InboxCountStore } from '../../../core/stores/inbox-count.store';
import { InboxEntry } from '../../../core/models';

const entry = (id: string, kind: InboxEntry['kind'] = 'note'): InboxEntry => ({
  kind,
  id,
  noteType: kind === 'note' ? 'text' : null,
  title: null,
  excerpt: `texto ${id}`,
  areaPath: null,
  origin: 'telegram',
  capturedAt: '2026-12-18T10:00:00',
});

/** bandeja-y-revision-semanal 2.3 - specs/bandeja «Procesar una entrada». */
describe('InboxStore', () => {
  let store: InboxStore;
  let counter: InboxCountStore;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let notes: { delete: ReturnType<typeof vi.fn> };
  let tasks: { delete: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    service = {
      get: vi.fn(() => of({ total: 2, items: [entry('n1'), entry('t1', 'task')] })),
      count: vi.fn(() => of(2)),
      processed: vi.fn(() => of(undefined)),
      setArea: vi.fn(() => of(undefined)),
      toTask: vi.fn(() => of('nueva')),
    };
    notes = { delete: vi.fn(() => of(undefined)) };
    tasks = { delete: vi.fn(() => of(undefined)) };
    TestBed.configureTestingModule({
      providers: [
        InboxStore,
        InboxCountStore,
        { provide: InboxService, useValue: service },
        { provide: NoteService, useValue: notes },
        { provide: TaskService, useValue: tasks },
      ],
    });
    store = TestBed.inject(InboxStore);
    counter = TestBed.inject(InboxCountStore);
  });

  it('carga la bandeja y pone el contador de la navegación', async () => {
    await store.load();

    expect(store.items().map((e) => e.id)).toEqual(['n1', 't1']);
    expect(store.total()).toBe(2);
    expect(counter.count()).toBe(2);
  });

  it('marcar como procesada saca la entrada y baja el contador', async () => {
    await store.load();

    expect(await store.processed(store.items()[0])).toBe(true);

    expect(service['processed']).toHaveBeenCalledWith('note', 'n1');
    expect(store.items().map((e) => e.id)).toEqual(['t1']);
    expect(counter.count()).toBe(1);
  });

  it('una nota se convierte en tarea del elemento elegido', async () => {
    await store.load();

    await store.toTask(store.items()[0], 'trabajo');

    expect(service['toTask']).toHaveBeenCalledWith('n1', 'trabajo');
    expect(store.total()).toBe(1);
  });

  it('borrar usa el DELETE de su tipo', async () => {
    await store.load();

    await store.remove(store.items()[1]);
    await store.remove(store.items()[0]);

    expect(tasks.delete).toHaveBeenCalledWith('t1');
    expect(notes.delete).toHaveBeenCalledWith('n1');
    expect(store.items()).toEqual([]);
    expect(counter.count()).toBe(0);
  });

  it('un fallo deja la entrada y enseña el error', async () => {
    service['setArea'].mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { error: { message: 'Entrada de la bandeja no encontrada.' } } })),
    );
    await store.load();

    expect(await store.setArea(store.items()[0], 'casa')).toBe(false);

    expect(store.items()).toHaveLength(2);
    expect(store.error()).toBeTruthy();
    expect(store.busy().size).toBe(0);
  });
});
