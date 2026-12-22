import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { CalendarService } from './calendar.service';
import { environment } from '../../../../environments/environment';

describe('CalendarService', () => {
  let service: CalendarService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/calendar`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CalendarService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('listCalendars GETs /calendar/calendars', () => {
    const payload = { isSuccess: true, isFailure: false, value: { calendars: [] } };
    service.listCalendars().subscribe((res) => expect(res.value.calendars).toEqual([]));
    http.expectOne(`${base}/calendars`).flush(payload);
  });

  it('listEvents sends areaId when an area is chosen', () => {
    const from = new Date('2026-11-14T00:00:00Z');
    const to = new Date('2026-11-21T00:00:00Z');
    const payload = { isSuccess: true, isFailure: false, value: { events: [] } };
    service.listEvents(from, to, 'area-1').subscribe();
    const req = http.expectOne((r) => r.url === `${base}/events`);
    expect(req.request.params.get('areaId')).toBe('area-1');
    req.flush(payload);
  });

  it('listEvents omits areaId when all', () => {
    const from = new Date('2026-11-14T00:00:00Z');
    const to = new Date('2026-11-21T00:00:00Z');
    const payload = { isSuccess: true, isFailure: false, value: { events: [] } };
    service.listEvents(from, to, 'all').subscribe();
    const req = http.expectOne((r) => r.url === `${base}/events`);
    expect(req.request.params.has('areaId')).toBe(false);
    req.flush(payload);
  });

  it('requestSync POSTs /calendar/sync', () => {
    service.requestSync().subscribe();
    http.expectOne({ method: 'POST', url: `${base}/sync` }).flush(null);
  });

  it('patchCalendar PATCHes /calendar/calendars/:id', () => {
    service.patchCalendar('cal-1', { areaId: 'area-1' }).subscribe();
    const req = http.expectOne(`${base}/calendars/cal-1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ areaId: 'area-1' });
    req.flush(null);
  });

  it('los bloques de tiempo van a la tarea o al evento, con las horas en UTC', () => {
    const api = {
      eventId: 'b1', calendarId: 'cal-1', calendarName: 'Personal', color: '#fff', startUtc: '2027-01-14T10:00:00', endUtc: null,
      isAllDay: false, isRecurring: false, movable: true,
    };
    const blocks = `${environment.apiUrl}/tasks/t1/blocks`;
    const [start, end] = [new Date('2027-01-14T10:00:00Z'), new Date('2027-01-14T11:00:00Z')];
    const value = (v: unknown) => ({ isSuccess: true, isFailure: false, value: v });

    service.listBlocks('t1').subscribe(([b]) => expect([b.start, b.end]).toEqual([start.toISOString(), start.toISOString()]));
    http.expectOne({ method: 'GET', url: blocks }).flush(value([api]));

    const body = { id: 'r1', calendarId: 'cal-1', startUtc: start.toISOString(), endUtc: end.toISOString() };
    service.reserveBlock('t1', body).subscribe();
    const reserve = http.expectOne({ method: 'POST', url: blocks });
    expect(reserve.request.body).toEqual(body);
    reserve.flush(value(api));

    service.moveBlock('b1', start, end).subscribe();
    const move = http.expectOne({ method: 'PUT', url: `${base}/blocks/b1` });
    expect(move.request.body).toEqual({ startUtc: start.toISOString(), endUtc: end.toISOString() });
    move.flush(value(api));

    service.removeBlock('b1').subscribe();
    http.expectOne({ method: 'DELETE', url: `${base}/blocks/b1` }).flush(null);
  });
});
