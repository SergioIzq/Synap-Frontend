import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { addMonths, isDay, monthDays } from '../../models';
import { JournalService } from './journal.service';

/** diario 2.1. */
describe('JournalService', () => {
  let service: JournalService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/journal`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(JournalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('completa con null la entrada y el ánimo que la API omite', async () => {
    const empty = firstValueFrom(service.get('2026-12-22'));
    http.expectOne(`${url}/2026-12-22`).flush({ value: { today: '2026-12-22', day: '2026-12-22' } });
    expect((await empty).entry).toBeNull();

    const written = firstValueFrom(service.get('2026-12-21'));
    http.expectOne(`${url}/2026-12-21`).flush({ value: { today: '2026-12-22', day: '2026-12-21', entry: { day: '2026-12-21', text: 'Hola' } } });
    expect((await written).entry).toEqual({ day: '2026-12-21', text: 'Hola', mood: null });
  });

  it('lista por intervalo, busca, guarda y borra por día', async () => {
    const list = firstValueFrom(service.list({ from: '2026-12-01', to: '2026-12-31' }));
    http.expectOne(`${url}?from=2026-12-01&to=2026-12-31`).flush({ value: { today: '2026-12-22', items: [{ day: '2026-12-03', excerpt: 'x' }] } });
    expect((await list).items).toEqual([{ day: '2026-12-03', excerpt: 'x', mood: null }]);

    const found = firstValueFrom(service.search('café'));
    http.expectOne((r) => r.url === `${url}/search` && r.params.get('q') === 'café').flush({ value: [] });
    expect(await found).toEqual([]);

    const saved = firstValueFrom(service.save('2026-12-22', { text: 'Hoy', mood: 'good' }));
    const put = http.expectOne({ method: 'PUT', url: `${url}/2026-12-22` });
    expect(put.request.body).toEqual({ text: 'Hoy', mood: 'good' });
    put.flush({ value: { day: '2026-12-22', text: 'Hoy', mood: 'good' } });
    expect((await saved).mood).toBe('good');

    const deleted = firstValueFrom(service.delete('2026-12-22'));
    http.expectOne({ method: 'DELETE', url: `${url}/2026-12-22` }).flush({});
    await deleted;
  });
});

describe('meses y días del diario', () => {
  it('suma meses cruzando el año', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });

  it('coloca el primer día con la semana en lunes', () => {
    // El 1 de diciembre de 2026 es martes; el 1 de noviembre, domingo.
    expect(monthDays('2026-12').offset).toBe(1);
    expect(monthDays('2026-12').days).toHaveLength(31);
    expect(monthDays('2026-11').offset).toBe(6);
    expect(monthDays('2024-02').days.at(-1)).toBe('2024-02-29');
  });

  it('solo acepta días que existen', () => {
    expect(isDay('2026-12-22')).toBe(true);
    expect([null, '', 'hoy', '2026-02-30', '2026-13-01', '2026-1-1'].some(isDay)).toBe(false);
  });
});
