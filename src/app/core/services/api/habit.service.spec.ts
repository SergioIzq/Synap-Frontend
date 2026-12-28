import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { HabitService } from './habit.service';

/** tarjeta-de-habitos 1.1: la API omite los campos nulos. */
describe('HabitService', () => {
  const url = `${environment.apiUrl}/habits`;
  const sent = { id: 'h1', name: 'Gimnasio', createdOn: '2026-12-28', currentStreak: 0, bestStreak: 0, checks: [] };
  const restored = { ...sent, icon: null, color: null, archivedAt: null, completionRate: null, startTime: null, durationMinutes: null };
  let service: HabitService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(HabitService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('completa con null lo que falta en la lista', async () => {
    const list = firstValueFrom(service.list());
    http.expectOne(url).flush({ value: { date: '2026-12-28', items: [sent] } });

    expect(await list).toEqual({ date: '2026-12-28', items: [restored] });
  });

  it('pide los días de los hábitos por rango y completa lo que falta', async () => {
    const day = { habitId: 'h1', name: 'Leer', day: '2026-12-28', done: false, canMark: true };
    const days = firstValueFrom(service.occurrences('2026-12-28', '2027-01-03'));
    http.expectOne(`${url}/occurrences?from=2026-12-28&to=2027-01-03`).flush({ value: [day] });

    expect(await days).toEqual([{ ...day, icon: null, color: null, startTime: null, durationMinutes: null }]);
  });

  it('completa con null lo que falta al marcar un día y conserva un 0 %', async () => {
    const marked = firstValueFrom(service.setDay('h1', '2026-12-28', true));
    http.expectOne({ method: 'PUT', url: `${url}/h1/checks/2026-12-28` }).flush({ value: { ...sent, completionRate: 0 } });

    expect(await marked).toEqual({ ...restored, completionRate: 0 });
  });
});
