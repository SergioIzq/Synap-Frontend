import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AreaNode } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AreasStore } from './areas.store';

const node = (id: string, parentId: string | null, name: string, extra: Partial<AreaNode> = {}): AreaNode => ({
  id, parentId, name, kind: null, color: null, icon: null, levelNames: null, position: 0, pending: 0, done: 0, total: 0, ...extra,
});

/** Montrel (azul) › ACME › {Web, App}; Universidad suelta. */
const NODES: AreaNode[] = [
  node('web', 'acme', 'Web', { pending: 2 }),
  node('montrel', null, 'Montrel', { color: 'blue', levelNames: ['Cliente', 'Proyecto'], pending: 3 }),
  node('uni', null, 'Universidad', { color: 'green' }),
  node('acme', 'montrel', 'ACME', { pending: 3 }),
  node('app', 'acme', 'App', { pending: 1, color: 'red' }),
];

/** ambitos-y-tareas tarea 2.2. */
describe('AreasStore', () => {
  let store: AreasStore;
  let service: { tree: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn>; move: ReturnType<typeof vi.fn>; reorder: ReturnType<typeof vi.fn> };
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    service = { tree: vi.fn(() => of(NODES)), create: vi.fn(), delete: vi.fn(), move: vi.fn(), reorder: vi.fn(() => of(undefined)) };
    notifications = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AreaService, useValue: service },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    store = TestBed.inject(AreasStore);
  });

  /** bloques-por-ambito 2.3. */
  it('sabe si un elemento cuelga de otro, a cualquier profundidad', async () => {
    await store.load();
    expect(['web', 'acme', 'montrel'].map((id) => store.isWithin('web', id))).toEqual([true, true, true]);
    expect([store.isWithin('montrel', 'web'), store.isWithin('uni', 'montrel'), store.isWithin(null, 'uni')]).toEqual([false, false, false]);
    expect(store.isWithin('archivado', 'archivado')).toBe(true);
  });

  it('builds the hierarchy from the flat list, siblings by name', async () => {
    await store.load();

    const tree = store.tree();
    expect(tree.map((n) => n.name)).toEqual(['Montrel', 'Universidad']);
    expect(tree[0].children[0].name).toBe('ACME');
    expect(tree[0].children[0].children.map((n) => n.name)).toEqual(['App', 'Web']);
    expect(tree[0].children[0].children[1].depth).toBe(2);
    expect(tree[0].children[0].children[1].path).toEqual(['Montrel', 'ACME', 'Web']);
  });

  it('inherits the colour from the nearest ancestor that has one', async () => {
    await store.load();

    expect(store.node('web')?.effectiveColor).toBe('blue');
    expect(store.node('app')?.effectiveColor).toBe('red');
  });

  it('lists options in tree order with their path', async () => {
    await store.load();

    expect(store.options().map((o) => o.pathLabel)).toEqual([
      'Montrel', 'Montrel › ACME', 'Montrel › ACME › App', 'Montrel › ACME › Web', 'Universidad',
    ]);
  });

  it('never offers an element or its subtree as a move target', async () => {
    await store.load();

    expect(store.moveTargets('acme').map((o) => o.id)).toEqual(['montrel', 'uni']);
  });

  it('remembers expanded nodes on this device', async () => {
    store.setExpanded('montrel', true);
    store.setExpanded('acme', true);
    store.setExpanded('acme', false);

    expect(JSON.parse(localStorage.getItem('areas_expanded')!)).toEqual(['montrel']);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AreaService, useValue: service },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    expect(TestBed.inject(AreasStore).isExpanded('montrel')).toBe(true);
  });

  it('reveals an element by expanding its ancestors', async () => {
    await store.load();

    store.reveal('web');

    expect(store.isExpanded('acme')).toBe(true);
    expect(store.isExpanded('montrel')).toBe(true);
    expect(store.isExpanded('web')).toBe(false);
  });

  it('reloads the tree after a change and expands the new child’s parent', async () => {
    await store.load();
    service.create.mockReturnValue(of('new'));

    const id = await store.create({ parentId: 'acme', name: 'Intranet' });

    expect(id).toBe('new');
    expect(service.tree).toHaveBeenCalledTimes(2);
    expect(store.isExpanded('acme')).toBe(true);
    expect(notifications.success).toHaveBeenCalledWith('Elemento creado');
  });

  it('shows the server’s message when deleting an element with content and rethrows', async () => {
    const { HttpErrorResponse } = await import('@angular/common/http');
    service.delete.mockReturnValue(throwError(() => new HttpErrorResponse({
      status: 400,
      error: { error: { message: 'El elemento tiene contenido; archívalo en su lugar.' } },
    })));

    await expect(store.delete('acme')).rejects.toBeTruthy();
    expect(notifications.error).toHaveBeenCalledWith('El elemento tiene contenido; archívalo en su lugar.');
  });

  it('keeps an error message when the tree cannot load', async () => {
    service.tree.mockReturnValue(throwError(() => new Error('network')));

    await store.load();

    expect(store.error()).toBe('No se pudieron cargar tus ámbitos.');
    expect(store.loaded()).toBe(false);
  });

  /** ambitos-y-tareas tarea 2.12: orden manual (specs/ambitos «Reordenar hermanos»). */
  describe('orden manual', () => {
    const UNI = [
      node('uni', null, 'Universidad'),
      node('cuarto', 'uni', 'Cuarto', { position: 0 }),
      node('primero', 'uni', 'Primero', { position: 1 }),
      node('segundo', 'uni', 'Segundo', { position: 2 }),
    ];
    const childNames = () => store.tree()[0].children.map((n) => n.name);

    it('orders siblings by position, not by name', async () => {
      service.tree.mockReturnValue(of(UNI));
      await store.load();

      expect(childNames()).toEqual(['Cuarto', 'Primero', 'Segundo']);
    });

    it('reorders at once, saves the whole order and does not reload', async () => {
      service.tree.mockReturnValue(of(UNI));
      await store.load();

      const saved = store.reorder('uni', ['primero', 'segundo', 'cuarto']);
      expect(childNames()).toEqual(['Primero', 'Segundo', 'Cuarto']);

      expect(await saved).toBe(true);
      expect(service.reorder).toHaveBeenCalledWith('uni', ['primero', 'segundo', 'cuarto']);
      expect(service.tree).toHaveBeenCalledTimes(1);
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('tells and reloads the server order when the change is refused', async () => {
      service.tree.mockReturnValue(of(UNI));
      await store.load();
      service.reorder.mockReturnValue(throwError(() => new Error('network')));

      expect(await store.reorder('uni', ['primero', 'segundo', 'cuarto'])).toBe(false);

      expect(notifications.error).toHaveBeenCalledWith('No se pudo cambiar el orden.');
      expect(childNames()).toEqual(['Cuarto', 'Primero', 'Segundo']);
    });
  });
});
