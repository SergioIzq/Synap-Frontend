import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { AreaTreeNode, TaskSearchResult } from '../../core/models';
import { NoteService } from '../../core/services/api/note.service';
import { TaskService } from '../../core/services/api/task.service';
import { CommandPaletteService } from '../../core/services/command-palette.service';
import { AuthStore } from '../../core/stores/auth.store';
import { AreasStore } from '../../features/areas/store/areas.store';
import { CommandPaletteComponent, PALETTE_DEBOUNCE_MS, normalizeText } from './command-palette.component';

const task = (id: string, title: string): TaskSearchResult => ({
  id, title, status: 'todo', priority: 'medium', dueDate: null, areaId: 'web', areaName: 'Web', areaColor: null,
  rootAreaId: 'montrel', rootAreaName: 'Montrel', recurrence: null,
});

const area = (id: string, name: string, path: string[]): AreaTreeNode =>
  ({ id, name, path, effectiveColor: null, children: [], parentId: null, depth: path.length - 1 }) as unknown as AreaTreeNode;

/** busqueda-global 2.2: la paleta de búsqueda global. */
describe('CommandPaletteComponent', () => {
  let fixture: ComponentFixture<CommandPaletteComponent>;
  let palette: CommandPaletteService;
  let tasks: { search: ReturnType<typeof vi.fn> };
  let notes: { search: ReturnType<typeof vi.fn> };
  let router: { navigate: ReturnType<typeof vi.fn>; navigateByUrl: ReturnType<typeof vi.fn> };
  const tree = signal<AreaTreeNode[]>([]);

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    tree.set([]);
    tasks = { search: vi.fn(() => of([])) };
    notes = { search: vi.fn(() => of({ items: [], page: 1, pageSize: 5, totalCount: 0 })) };
    router = { navigate: vi.fn(() => Promise.resolve(true)), navigateByUrl: vi.fn(() => Promise.resolve(true)) };

    TestBed.configureTestingModule({
      imports: [CommandPaletteComponent],
      providers: [
        { provide: TaskService, useValue: tasks },
        { provide: NoteService, useValue: notes },
        { provide: AreasStore, useValue: { tree, ensureLoaded: vi.fn(() => Promise.resolve()) } },
        { provide: AuthStore, useValue: { userId: signal('u1') } },
        { provide: Router, useValue: router },
      ],
    });
    palette = TestBed.inject(CommandPaletteService);
    fixture = TestBed.createComponent(CommandPaletteComponent);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  function settle(): void {
    TestBed.tick();
    vi.advanceTimersByTime(PALETTE_DEBOUNCE_MS);
    TestBed.tick();
    fixture.detectChanges();
  }

  function open(): void {
    palette.open();
    settle();
  }

  function input(): HTMLInputElement {
    return fixture.nativeElement.querySelector('input');
  }

  function type(text: string): void {
    input().value = text;
    input().dispatchEvent(new Event('input'));
    settle();
  }

  function key(name: string): void {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    settle();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('groups tasks, notes and areas and offers matching actions', () => {
    tree.set([area('montrel', 'Montrel', ['Montrel'])]);
    tasks.search.mockReturnValue(of([task('t1', 'Factura Montrel'), task('t2', 'Reunión Montrel')]));
    notes.search.mockReturnValue(of({ items: [{ id: 'n1', title: 'Acta Montrel', content: '' }], page: 1, pageSize: 5, totalCount: 1 }));
    open();

    type('montrel');

    const labels = [...fixture.nativeElement.querySelectorAll('.group-label')].map((l: Element) => l.textContent?.trim());
    expect(labels).toEqual(['Tareas', 'Notas', 'Ámbitos', 'Acciones']);
    expect(text()).toContain('Factura Montrel');
    expect(text()).toContain('Acta Montrel');
    expect(text()).toContain('Nueva tarea en Montrel');
    expect(tasks.search).toHaveBeenCalledWith('montrel');
  });

  /** specs/busqueda-global «Respuesta desordenada». */
  it('keeps the results of the last query when an older answer arrives later', () => {
    const answers: Record<string, Subject<TaskSearchResult[]>> = { mon: new Subject(), montrel: new Subject() };
    tasks.search.mockImplementation((q: string) => answers[q]);
    open();

    type('mon');
    type('montrel');
    answers['montrel'].next([task('t1', 'Factura Montrel')]);
    answers['mon'].next([task('t9', 'Monitor viejo')]);
    fixture.detectChanges();

    expect(text()).toContain('Factura Montrel');
    expect(text()).not.toContain('Monitor viejo');
  });

  /** specs/busqueda-global «Ir con teclado». */
  it('moves with the arrows and opens the chosen task with Enter, closing itself', () => {
    tasks.search.mockReturnValue(of([task('t1', 'Informe anual'), task('t2', 'Informe trimestral')]));
    open();
    type('informe');

    key('ArrowDown');
    key('Enter');

    expect(router.navigate).toHaveBeenCalledWith(['/app/tareas', 't2']);
    expect(palette.isOpen()).toBe(false);
  });

  /** specs/busqueda-global «Recientes». */
  it('shows what was opened from it when reopened empty, remembered per user', () => {
    notes.search.mockReturnValue(of({ items: [{ id: 'n1', title: 'Acta de la reunión', content: '' }], page: 1, pageSize: 5, totalCount: 1 }));
    open();
    type('acta');
    key('Enter');
    expect(router.navigate).toHaveBeenCalledWith(['/app/notes', 'n1']);

    open();

    expect(text()).toContain('Recientes');
    expect(text()).toContain('Acta de la reunión');
    expect(JSON.parse(localStorage.getItem('synap.palette.u1')!)).toEqual([{ kind: 'note', id: 'n1', title: 'Acta de la reunión' }]);
  });

  it('with an empty text shows the navigation actions and does not ask the server', () => {
    open();

    expect(text()).toContain('Ir a Hoy');
    expect(text()).toContain('Ir a Configuración');
    expect(tasks.search).not.toHaveBeenCalled();
  });

  it('one letter does not search, and Escape closes it', () => {
    open();
    type('a');
    expect(tasks.search).not.toHaveBeenCalled();

    key('Escape');
    expect(palette.isOpen()).toBe(false);
  });

  it('«Nueva nota» opens the composer', () => {
    open();
    type('nueva nota');
    key('Enter');

    expect(router.navigate).toHaveBeenCalledWith(['/app/notes'], { queryParams: { compose: 1 } });
  });

  it('compares areas without case or accents', () => {
    expect(normalizeText(' Cálculo ')).toBe('calculo');
  });
});
