import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { JournalDayView, JournalEntry, JournalItem } from '../../../core/models';
import { JournalService } from '../../../core/services/api/journal.service';
import { JournalStore } from './journal.store';

const TODAY = '2026-12-22';
const entry = (day: string, text = 'Texto', mood: JournalEntry['mood'] = null): JournalEntry => ({ day, text, mood });
const view = (day: string, found: JournalEntry | null = null): JournalDayView => ({ today: TODAY, day, entry: found });
const item = (day: string): JournalItem => ({ day, mood: null, excerpt: 'x' });
const apiError = (message: string) => new HttpErrorResponse({ status: 400, error: { error: { message } } });

/** diario 2.2 - specs/diario. */
describe('JournalStore', () => {
  let store: JournalStore;
  let service: Record<'list' | 'get' | 'save' | 'delete' | 'search', ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      list: vi.fn(() => of({ today: TODAY, items: [item('2026-12-03')] })),
      get: vi.fn((day: string) => of(view(day))),
      save: vi.fn((day: string, input: { text: string; mood: JournalEntry['mood'] }) => of(entry(day, input.text, input.mood))),
      delete: vi.fn(() => of(undefined)),
      search: vi.fn(() => of([item(TODAY)])),
    };
    TestBed.configureTestingModule({ providers: [JournalStore, { provide: JournalService, useValue: service }] });
    store = TestBed.inject(JournalStore);
  });

  it('sin día, con uno futuro o con uno que no existe abre hoy', async () => {
    for (const wanted of [null, '2026-12-23', '2026-02-30']) {
      await store.open(wanted);
      expect(store.day()).toBe(TODAY);
    }
    expect(store.month()).toBe('2026-12');
    expect(store.dayReady()).toBe(true);
  });

  it('abrir un día de otro mes lleva allí el mes', async () => {
    await store.open('2024-02-29');

    expect(store.day()).toBe('2024-02-29');
    expect(service.list).toHaveBeenLastCalledWith({ from: '2024-02-01', to: '2024-02-29' });
  });

  it('si ya ha pasado la medianoche, «hoy» es el día nuevo', async () => {
    await store.open(null);
    service.get.mockImplementation((day: string) => of({ ...view(day), today: '2026-12-23' }));

    await store.refresh(null);

    expect(store.day()).toBe('2026-12-23');
  });

  it('descarta la respuesta de un día que ya no es el abierto', async () => {
    await store.open(null);
    const slow = new Subject<JournalDayView>();
    service.get.mockReturnValueOnce(slow);
    const first = store.open('2026-12-01');
    await store.open('2026-12-02');
    slow.next(view('2026-12-01', entry('2026-12-01', 'Atrasada')));
    slow.complete();
    await first;

    expect(store.day()).toBe('2026-12-02');
    expect(store.text()).toBe('');
  });

  it('guardar deja de tener cambios y señala el día en el mes', async () => {
    await store.open(null);
    store.text.set(' Un buen día ');
    store.mood.set('good');
    expect(store.dirty()).toBe(true);

    expect(await store.save()).toBe(true);

    expect(service.save).toHaveBeenCalledWith(TODAY, { text: 'Un buen día', mood: 'good' });
    expect(store.dirty()).toBe(false);
    expect(store.items().get(TODAY)?.mood).toBe('good');
  });

  it('si falla el guardado conserva el texto y el ánimo', async () => {
    await store.open(null);
    store.text.set('No lo pierdas');
    store.mood.set('bad');
    service.save.mockReturnValue(throwError(() => apiError('No se puede.')));

    expect(await store.save()).toBe(false);

    expect([store.text(), store.mood(), store.saveError(), store.dirty()]).toEqual(['No lo pierdas', 'bad', 'No se puede.', true]);
  });

  it('borrar vacía el día y lo quita del mes y de los resultados', async () => {
    service.get.mockReturnValue(of(view(TODAY, entry(TODAY, 'Hola', 'good'))));
    service.list.mockReturnValue(of({ today: TODAY, items: [item(TODAY)] }));
    await store.open(null);
    await store.search('hola');

    await store.remove();

    expect([store.entry(), store.text(), store.mood(), store.dirty()]).toEqual([null, '', null, false]);
    expect(store.items().size).toBe(0);
    expect(store.results()).toEqual([]);
  });

  it('recargar no toca un borrador con cambios', async () => {
    await store.open(null);
    store.text.set('A medias');
    service.get.mockClear();

    await store.refresh(null);

    expect(service.get).not.toHaveBeenCalled();
    expect(store.text()).toBe('A medias');
  });

  it('no busca con menos de dos caracteres y descarta la búsqueda anterior', async () => {
    await store.search('a');
    expect(service.search).not.toHaveBeenCalled();

    const slow = new Subject<JournalItem[]>();
    service.search.mockReturnValueOnce(slow);
    const first = store.search('dentista');
    await store.search('');
    slow.next([item(TODAY)]);
    slow.complete();
    await first;

    expect(store.results()).toBeNull();
  });
});
