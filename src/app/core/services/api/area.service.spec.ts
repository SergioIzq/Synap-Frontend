import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AreaService } from './area.service';

/** ambitos-y-tareas tarea 2.1. */
describe('AreaService', () => {
  let service: AreaService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/areas`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AreaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('tree() unwraps the flat list', async () => {
    const node = { id: 'a', parentId: null, name: 'Montrel', kind: null, color: 'blue', icon: null, levelNames: ['Cliente'], pending: 2, done: 1, total: 3 };
    const promise = firstValueFrom(service.tree());
    http.expectOne({ method: 'GET', url: `${base}/tree` }).flush({ value: [node] });
    expect(await promise).toEqual([node]);
  });

  it('tree() treats an element without parentId as a root, as the server sends it', async () => {
    const promise = firstValueFrom(service.tree());
    http.expectOne({ method: 'GET', url: `${base}/tree` }).flush({
      value: [{ id: 'm', name: 'Montrel', color: 'orange', levelNames: ['Cliente'], pending: 0, done: 0, total: 0 }],
    });
    expect((await promise)[0].parentId).toBeNull();
  });

  it('create() posts the element and returns its id', async () => {
    const promise = firstValueFrom(service.create({ parentId: 'p', name: 'ACME', kind: 'Cliente' }));
    const req = http.expectOne({ method: 'POST', url: base });
    expect(req.request.body).toEqual({ parentId: 'p', name: 'ACME', kind: 'Cliente' });
    req.flush({ value: 'new-id' });
    expect(await promise).toBe('new-id');
  });

  it('update() puts to the element', async () => {
    const promise = firstValueFrom(service.update('a', { name: 'Montrel', levelNames: ['Cliente', 'Proyecto'] }));
    const req = http.expectOne({ method: 'PUT', url: `${base}/a` });
    expect(req.request.body.levelNames).toEqual(['Cliente', 'Proyecto']);
    req.flush({});
    await promise;
  });

  it('move() sends a null parent to turn it into a root', async () => {
    const promise = firstValueFrom(service.move('a', null));
    const req = http.expectOne({ method: 'POST', url: `${base}/a/move` });
    expect(req.request.body).toEqual({ parentId: null });
    req.flush({});
    await promise;
  });

  it('reorder() sends the whole order for the children of an element or for the roots', async () => {
    const children = firstValueFrom(service.reorder('uni', ['b', 'a']));
    const childrenReq = http.expectOne({ method: 'PUT', url: `${base}/uni/children/order` });
    expect(childrenReq.request.body).toEqual({ areaIds: ['b', 'a'] });
    childrenReq.flush({});
    await children;

    const roots = firstValueFrom(service.reorder(null, ['m', 'u']));
    http.expectOne({ method: 'PUT', url: `${base}/order` }).flush({});
    await roots;
  });

  it('archive(), restore() and delete() hit their endpoints', async () => {
    const archived = firstValueFrom(service.archive('a'));
    http.expectOne({ method: 'POST', url: `${base}/a/archive` }).flush({});
    await archived;

    const restored = firstValueFrom(service.restore('a'));
    http.expectOne({ method: 'POST', url: `${base}/a/restore` }).flush({});
    await restored;

    const deleted = firstValueFrom(service.delete('a'));
    http.expectOne({ method: 'DELETE', url: `${base}/a` }).flush({});
    await deleted;
  });

  it('tasks() asks for descendants only when told to', async () => {
    const direct = firstValueFrom(service.tasks('a'));
    const directReq = http.expectOne((req) => req.url === `${base}/a/tasks`);
    expect(directReq.request.params.has('includeDescendants')).toBe(false);
    directReq.flush({ value: [] });
    await direct;

    const all = firstValueFrom(service.tasks('a', true));
    const allReq = http.expectOne((req) => req.url === `${base}/a/tasks`);
    expect(allReq.request.params.get('includeDescendants')).toBe('true');
    allReq.flush({ value: [] });
    await all;
  });

  it('archived() and get() unwrap their values', async () => {
    const archived = firstValueFrom(service.archived());
    http.expectOne({ method: 'GET', url: `${base}/archived` }).flush({ value: [] });
    expect(await archived).toEqual([]);

    const detail = firstValueFrom(service.get('a'));
    http.expectOne({ method: 'GET', url: `${base}/a` }).flush({ value: { id: 'a', children: [{ id: 'b', parentId: 'a' }] } });
    expect(await detail).toEqual({ id: 'a', parentId: null, children: [{ id: 'b', parentId: 'a' }] });
  });
});
