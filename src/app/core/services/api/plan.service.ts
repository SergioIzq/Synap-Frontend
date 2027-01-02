import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, DayPlan, FirstSlot, PlanHours, PlanRequest, SlotRequest } from '../../models';
import { browserTimezone } from '../../utils/dates';

/** La propuesta de plan de un día y la búsqueda de un hueco - /api/plan (specs/planificacion-del-dia). */
@Injectable({ providedIn: 'root' })
export class PlanService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/plan`;

  get({ date, hours, areaId }: PlanRequest): Observable<DayPlan> {
    const params: Record<string, string> = { date, ...hoursParams(hours) };
    if (areaId) params['areaId'] = areaId;
    return this.http.get<ApiResult<DayPlan>>(this.apiUrl, { params }).pipe(map((res) => res.value));
  }

  /** El primer rato libre donde cabe una duración. Solo lee. */
  firstSlot({ minutes, hours, weekends, dueDate, after, ignoreEventId, areaId }: SlotRequest): Observable<FirstSlot> {
    const params: Record<string, string> = { minutes: `${minutes}`, weekends: `${weekends}`, ...hoursParams(hours) };
    if (dueDate) params['dueDate'] = dueDate;
    if (after) params['after'] = after.toISOString();
    if (ignoreEventId) params['ignoreEventId'] = ignoreEventId;
    if (areaId) params['areaId'] = areaId;
    return this.http.get<ApiResult<FirstSlot>>(`${this.apiUrl}/slot`, { params }).pipe(map((res) => res.value));
  }
}

function hoursParams(hours: PlanHours): Record<string, string> {
  const params: Record<string, string> = { from: hours.from, to: hours.to };
  if (hours.hasBreak) {
    params['breakFrom'] = hours.breakFrom;
    params['breakTo'] = hours.breakTo;
  }
  // Las horas son del reloj de este dispositivo, que puede no ser la zona guardada en el servidor.
  const timezone = browserTimezone();
  if (timezone) params['timezone'] = timezone;
  return params;
}
