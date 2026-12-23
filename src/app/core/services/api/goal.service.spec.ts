import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { formatGoalValue } from '../../models';
import { GoalService } from './goal.service';

/** objetivos-en-ambitos 2.1. */
describe('GoalService', () => {
  let service: GoalService;
  let http: HttpTestingController;
  const areaUrl = `${environment.apiUrl}/areas/a/goals`;
  const goalUrl = `${environment.apiUrl}/goals/g`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(GoalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('list() deja como null los campos que el servidor no envía', async () => {
    const promise = firstValueFrom(service.list('a'));
    http.expectOne({ method: 'GET', url: areaUrl }).flush({
      value: [{ id: 'g', title: 'Aprobar', measure: 'tasks', progress: 0, tasksDone: 0, tasksTotal: 0 }],
    });
    expect((await promise)[0]).toEqual({
      id: 'g', title: 'Aprobar', measure: 'tasks', progress: 0, tasksDone: 0, tasksTotal: 0,
      description: null, targetDate: null, startValue: null, currentValue: null, targetValue: null, unit: null, tasks: [], achievedAt: null,
      kashGoalId: null, kashSyncedAt: null,
    });
  });

  it('create() envía la forma de medir y update() no', async () => {
    const created = firstValueFrom(service.create('a', 'tasks', { title: 'Aprobar', taskIds: ['t'] }));
    const post = http.expectOne({ method: 'POST', url: areaUrl });
    expect(post.request.body).toEqual({ measure: 'tasks', title: 'Aprobar', taskIds: ['t'] });
    post.flush({ value: 'g' });
    expect(await created).toBe('g');

    const updated = firstValueFrom(service.update('g', { title: 'Aprobar ya' }));
    const put = http.expectOne({ method: 'PUT', url: goalUrl });
    expect(put.request.body).toEqual({ title: 'Aprobar ya' });
    put.flush({});
    await updated;
  });

  it('cambia el valor, consigue, reabre y borra', async () => {
    const calls = [
      { run: service.setValue('g', 0), method: 'PUT', url: `${goalUrl}/value`, body: { value: 0 } },
      { run: service.setAchieved('g', true), method: 'POST', url: `${goalUrl}/achieve`, body: null },
      { run: service.setAchieved('g', false), method: 'POST', url: `${goalUrl}/reopen`, body: null },
      { run: service.delete('g'), method: 'DELETE', url: goalUrl, body: null },
    ];
    for (const { run, method, url, body } of calls) {
      const promise = firstValueFrom(run);
      const req = http.expectOne({ method, url });
      expect(req.request.body).toEqual(body);
      req.flush({});
      await promise;
    }
  });

  it('lista los ahorros de Kash, los actualiza y desvincula', async () => {
    const options = firstValueFrom(service.kashGoals());
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/goals/kash` }).flush({
      value: { status: 'ok', goals: [{ id: 'j', name: 'Japón', saved: 750, target: 3000 }] },
    });
    expect(await options).toEqual({ status: 'ok', goals: [{ id: 'j', name: 'Japón', saved: 750, target: 3000, deadline: null }] });

    const sync = firstValueFrom(service.syncKash('a'));
    http.expectOne({ method: 'POST', url: `${areaUrl}/kash-sync` }).flush({ value: { status: 'ok', missing: ['g'] } });
    expect((await sync).missing).toEqual(['g']);

    const unlinked = firstValueFrom(service.unlinkKash('g'));
    http.expectOne({ method: 'DELETE', url: `${goalUrl}/kash` }).flush({});
    await unlinked;
  });

  it('formatea los valores en español con su unidad', () => {
    expect(formatGoalValue(15000.5, '€')).toBe('15.000,5 €');
    expect(formatGoalValue(-3, null)).toBe('-3');
  });
});
