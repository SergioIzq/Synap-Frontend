import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { TaskService } from './task.service';

/** ambitos-y-tareas tarea 2.1. */
describe('TaskService', () => {
  let service: TaskService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/tasks`;
  const checklist = { items: [{ id: 'i1', text: 'Cajas', done: true, position: 0 }], done: 1, total: 1 };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TaskService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('byDueDate() sends the range as plain days', async () => {
    const promise = firstValueFrom(service.byDueDate('2026-12-01', '2026-12-31'));
    const req = http.expectOne((r) => r.method === 'GET' && r.url === base);
    expect(req.request.params.get('dueFrom')).toBe('2026-12-01');
    expect(req.request.params.get('dueTo')).toBe('2026-12-31');
    req.flush({ value: [] });
    expect(await promise).toEqual([]);
  });

  it('create() posts the area with the fields', async () => {
    const promise = firstValueFrom(service.create('a1', { title: 'Entregar práctica 2', dueDate: '2026-12-15' }));
    const req = http.expectOne({ method: 'POST', url: base });
    expect(req.request.body).toEqual({ areaId: 'a1', title: 'Entregar práctica 2', dueDate: '2026-12-15' });
    req.flush({ value: 't1' });
    expect(await promise).toBe('t1');
  });

  it('create() sends the initial checklist in the body (crear-tarea-con-checklist 2.1)', async () => {
    const promise = firstValueFrom(service.create('a1', { title: 'Preparar viaje', priority: 'high', checklist: ['reservar hotel', 'sacar billetes'] }));
    const req = http.expectOne({ method: 'POST', url: base });
    expect(req.request.body).toEqual({ areaId: 'a1', title: 'Preparar viaje', priority: 'high', checklist: ['reservar hotel', 'sacar billetes'] });
    req.flush({ value: 't1' });
    expect(await promise).toBe('t1');
  });

  it('setStatus() patches only the status and returns the cancelled reminders', async () => {
    const promise = firstValueFrom(service.setStatus('t1', 'done'));
    const req = http.expectOne({ method: 'PATCH', url: `${base}/t1/status` });
    expect(req.request.body).toEqual({ status: 'done' });
    req.flush({ value: { status: 'done', cancelledReminders: 2 } });
    expect(await promise).toEqual({ status: 'done', cancelledReminders: 2 });
  });

  it('sends the recurrence and returns the next occurrence (tareas-recurrentes 2.1)', async () => {
    const created = firstValueFrom(service.create('a1', { title: 'Sacar la basura', dueDate: '2026-12-14', recurrence: 'weekly:0' }));
    const createReq = http.expectOne({ method: 'POST', url: base });
    expect(createReq.request.body).toEqual({ areaId: 'a1', title: 'Sacar la basura', dueDate: '2026-12-14', recurrence: 'weekly:0' });
    createReq.flush({ value: 't1' });
    await created;

    const updated = firstValueFrom(service.update('t1', { title: 'Sacar la basura', dueDate: '2026-12-14', recurrence: null }));
    const updateReq = http.expectOne({ method: 'PUT', url: `${base}/t1` });
    expect(updateReq.request.body).toEqual({ title: 'Sacar la basura', dueDate: '2026-12-14', recurrence: null });
    updateReq.flush({ value: { status: 'todo', cancelledReminders: 0, nextOccurrence: null } });
    await updated;

    const done = firstValueFrom(service.setStatus('t1', 'done'));
    http.expectOne({ method: 'PATCH', url: `${base}/t1/status` }).flush({
      value: { status: 'done', cancelledReminders: 0, nextOccurrence: { id: 't2', dueDate: '2026-12-21' } },
    });
    expect((await done).nextOccurrence).toEqual({ id: 't2', dueDate: '2026-12-21' });
  });

  it('search() asks for the text and returns the results (busqueda-global 2.1)', async () => {
    const promise = firstValueFrom(service.search('práctica'));
    const req = http.expectOne((r) => r.method === 'GET' && r.url === `${base}/search`);
    expect(req.request.params.get('q')).toBe('práctica');
    const results = [{ id: 't1', title: 'Revisar la práctica', status: 'todo', priority: 'medium', dueDate: null, areaId: 'a1', areaName: 'Cálculo', areaColor: 'teal', rootAreaId: 'u', rootAreaName: 'Universidad', recurrence: null }];
    req.flush({ value: results });
    expect(await promise).toEqual(results);
  });

  it('update(), move() and delete() hit their endpoints', async () => {
    const updated = firstValueFrom(service.update('t1', { title: 'Otra', priority: 'high' }));
    http.expectOne({ method: 'PUT', url: `${base}/t1` }).flush({ value: { status: 'todo', cancelledReminders: 0 } });
    await updated;

    const moved = firstValueFrom(service.move('t1', 'a2'));
    const moveReq = http.expectOne({ method: 'POST', url: `${base}/t1/move` });
    expect(moveReq.request.body).toEqual({ areaId: 'a2' });
    moveReq.flush({});
    await moved;

    const deleted = firstValueFrom(service.delete('t1'));
    http.expectOne({ method: 'DELETE', url: `${base}/t1` }).flush({});
    await deleted;
  });

  it('checklist operations return the whole list with its progress', async () => {
    const added = firstValueFrom(service.addItem('t1', 'Cajas'));
    http.expectOne({ method: 'POST', url: `${base}/t1/checklist` }).flush({ value: checklist });
    expect(await added).toEqual(checklist);

    const marked = firstValueFrom(service.updateItem('t1', 'i1', { done: true }));
    const markReq = http.expectOne({ method: 'PUT', url: `${base}/t1/checklist/i1` });
    expect(markReq.request.body).toEqual({ done: true });
    markReq.flush({ value: checklist });
    await marked;

    const reordered = firstValueFrom(service.reorder('t1', ['i1']));
    const orderReq = http.expectOne({ method: 'PUT', url: `${base}/t1/checklist/order` });
    expect(orderReq.request.body).toEqual({ itemIds: ['i1'] });
    orderReq.flush({ value: checklist });
    await reordered;

    const removed = firstValueFrom(service.deleteItem('t1', 'i1'));
    http.expectOne({ method: 'DELETE', url: `${base}/t1/checklist/i1` }).flush({ value: { items: [], done: 0, total: 0 } });
    expect((await removed).total).toBe(0);
  });
});
