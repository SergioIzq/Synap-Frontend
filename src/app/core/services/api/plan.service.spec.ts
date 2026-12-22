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

  it('sin pausa ni ámbito no los envía', () => {
    expect(Object.keys(params({ hasBreak: false }, null)).sort()).toEqual(['date', 'from', 'timezone', 'to']);
  });
});
