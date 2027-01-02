import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FocusSession, FocusTotals, countdown, focusLabel } from '../../models';
import { FocusService } from './focus.service';

/** sesiones-pomodoro 2.1. */
describe('FocusService', () => {
  let service: FocusService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FocusService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const ends = (path: string) => (req: { url: string }) => req.url.endsWith(path);

  it('completa los campos nulos que omite la API, y sin sesión da null', () => {
    const seen: (FocusSession | null)[] = [];
    service.current().subscribe((session) => seen.push(session));
    http.expectOne(ends('/focus-sessions/current')).flush({ isSuccess: true, value: {} });
    service.current().subscribe((session) => seen.push(session));
    http.expectOne(ends('/focus-sessions/current')).flush({ isSuccess: true, value: { session: { id: 's', status: 'running' } } });
    expect(seen).toEqual([null, { id: 's', status: 'running', areaColor: null, taskId: null, taskTitle: null }]);
  });

  it('pide los totales con la zona horaria del navegador', () => {
    let totals: FocusTotals | undefined;
    service.totals({ taskId: 't1' }).subscribe((value) => (totals = value));
    const req = http.expectOne(ends('/focus-sessions/totals'));
    expect(req.request.params.get('taskId')).toBe('t1');
    expect(req.request.params.get('timezone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    req.flush({ isSuccess: true, value: { totalSeconds: 60, totalCompleted: 0, weekSeconds: 0, weekCompleted: 0 } });
    expect(totals!.totalSeconds).toBe(60);
  });

  it('escribe duraciones y cuentas atrás', () => {
    expect([0, 29, 720, 3600, 4500].map(focusLabel)).toEqual(['0 min', '0 min', '12 min', '1 h', '1 h 15 min']);
    expect([0, 65, 7200].map(countdown)).toEqual(['0:00', '1:05', '120:00']);
  });
});
