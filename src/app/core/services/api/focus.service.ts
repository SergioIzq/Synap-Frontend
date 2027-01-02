import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, FocusFinished, FocusSession, FocusTotals } from '../../models';
import { browserTimezone } from '../../utils/dates';

/** /api/focus-sessions (specs/sesiones-pomodoro). La API omite los campos nulos: aquí se completan. */
@Injectable({ providedIn: 'root' })
export class FocusService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/focus-sessions`;

  /** Con tarea manda su elemento. El `id` lo elige la web: repetir la petición no lo duplica. */
  start(input: { id: string; areaId: string | null; taskId: string | null; minutes: number }): Observable<FocusSession> {
    return this.http.post<ApiResult<FocusSession>>(this.apiUrl, input).pipe(map((res) => withNulls(res.value)));
  }

  current(): Observable<FocusSession | null> {
    return this.http
      .get<ApiResult<{ session?: FocusSession | null }>>(`${this.apiUrl}/current`)
      .pipe(map((res) => (res.value?.session ? withNulls(res.value.session) : null)));
  }

  pause(id: string): Observable<FocusSession> {
    return this.http.post<ApiResult<FocusSession>>(`${this.apiUrl}/${id}/pause`, {}).pipe(map((res) => withNulls(res.value)));
  }

  resume(id: string): Observable<FocusSession> {
    return this.http.post<ApiResult<FocusSession>>(`${this.apiUrl}/${id}/resume`, {}).pipe(map((res) => withNulls(res.value)));
  }

  finish(id: string): Observable<FocusFinished> {
    return this.http.post<ApiResult<FocusFinished>>(`${this.apiUrl}/${id}/finish`, {}).pipe(map((res) => res.value));
  }

  discard(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
  }

  totals(target: { taskId: string } | { areaId: string }): Observable<FocusTotals> {
    const timezone = browserTimezone();
    return this.http
      .get<ApiResult<FocusTotals>>(`${this.apiUrl}/totals`, { params: { ...target, ...(timezone ? { timezone } : {}) } })
      .pipe(map((res) => res.value));
  }
}

function withNulls(session: FocusSession): FocusSession {
  return { ...session, areaColor: session.areaColor ?? null, taskId: session.taskId ?? null, taskTitle: session.taskTitle ?? null };
}
