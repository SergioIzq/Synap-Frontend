import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, TodayAreaFilter, TodayMoney, TodayView } from '../../models';

/** La vista «Hoy» - /api/today (specs/vista-hoy, design.md D1). */
@Injectable({ providedIn: 'root' })
export class TodayService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/today`;

  get(areaId: TodayAreaFilter = null): Observable<TodayView> {
    const params: Record<string, string> = areaId ? { areaId } : {};
    return this.http.get<ApiResult<TodayView>>(this.apiUrl, { params }).pipe(map((res) => res.value));
  }

  /** Aparte de la vista: depende de Kash, que puede tardar. */
  money(): Observable<TodayMoney> {
    return this.http.get<ApiResult<TodayMoney>>(`${this.apiUrl}/money`).pipe(map((res) => res.value));
  }
}
