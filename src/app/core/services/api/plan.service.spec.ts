import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PlanHours } from '../../models';
import { browserTimezone } from '../../utils/dates';
import { PlanService } from './plan.service';

describe('PlanService', () => {
  const hours: PlanHours = { from: '09:00', to: '19:00', hasBreak: true, breakFrom: '14:00', breakTo: '15:00' };

  function params(over: Partial<PlanHours>, areaId: string | null): Record<string, string | null> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(PlanService).get({ date: '2027-01-14', hours: { ...hours, ...over }, areaId }).subscribe();
    const sent = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/plan')).request.params;
    return Object.fromEntries(sent.keys().map((key) => [key, sent.get(key)]));
  }

  it('envía el día, el horario, la pausa, la zona del dispositivo y el ámbito', () => {
    expect(params({}, 'montrel')).toEqual({
      date: '2027-01-14', from: '09:00', to: '19:00', breakFrom: '14:00', breakTo: '15:00', timezone: browserTimezone(), areaId: 'montrel',
    });
  });

  /** planificar-al-crear-tarea 2.2. */
  it('la búsqueda de hueco envía solo lo que se indica', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(PlanService);
    const sent = () => {
      const { params } = http.expectOne((r) => r.url.endsWith('/plan/slot')).request;
      return Object.fromEntries(params.keys().map((key) => [key, params.get(key)]));
    };
    const base = { minutes: '90', from: '09:00', to: '19:00', timezone: browserTimezone() };

    service.firstSlot({ minutes: 90, hours: { ...hours, hasBreak: false }, weekends: false, dueDate: null }).subscribe();
    expect(sent()).toEqual({ ...base, weekends: 'false' });

    const after = new Date('2027-01-14T10:00:00Z');
    service.firstSlot({ minutes: 90, hours, weekends: true, dueDate: '2027-01-15', after, ignoreEventId: 'b1', areaId: 'web' }).subscribe();
    expect(sent()).toEqual({
      ...base, weekends: 'true', breakFrom: '14:00', breakTo: '15:00', dueDate: '2027-01-15', after: after.toISOString(), ignoreEventId: 'b1', areaId: 'web',
    });
  });

  it('sin pausa ni ámbito no los envía', () => {
    expect(Object.keys(params({ hasBreak: false }, null)).sort()).toEqual(['date', 'from', 'timezone', 'to']);
  });
});
