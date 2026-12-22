import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, DayPlan, PlanRequest } from '../../models';
import { browserTimezone } from '../../utils/dates';

/** La propuesta de plan de un día - /api/plan (specs/planificacion-del-dia, design.md D3). */
@Injectable({ providedIn: 'root' })
export class PlanService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/plan`;

  get({ date, hours, areaId }: PlanRequest): Observable<DayPlan> {
    const params: Record<string, string> = { date, from: hours.from, to: hours.to };
    if (hours.hasBreak) {
      params['breakFrom'] = hours.breakFrom;
      params['breakTo'] = hours.breakTo;
    }
    // Las horas son del reloj de este dispositivo, que puede no ser la zona guardada en el servidor.
    const timezone = browserTimezone();
    if (timezone) params['timezone'] = timezone;
    if (areaId) params['areaId'] = areaId;
    return this.http.get<ApiResult<DayPlan>>(this.apiUrl, { params }).pipe(map((res) => res.value));
  }
}
