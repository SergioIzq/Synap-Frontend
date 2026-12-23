import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, InboxKind, InboxView, ReviewMoney, ReviewView } from '../../models';

/**
 * La bandeja (/api/inbox) y la revisión semanal (/api/review) - specs/bandeja y
 * specs/revision-semanal. Borrar una entrada usa el DELETE de notas o de tareas.
 */
@Injectable({ providedIn: 'root' })
export class InboxService {
  private readonly http = inject(HttpClient);
  private readonly inboxUrl = `${environment.apiUrl}/inbox`;
  private readonly reviewUrl = `${environment.apiUrl}/review`;

  get(): Observable<InboxView> {
    return this.http.get<ApiResult<InboxView>>(this.inboxUrl).pipe(map((res) => res.value));
  }

  count(): Observable<number> {
    return this.http.get<ApiResult<{ total: number }>>(`${this.inboxUrl}/count`).pipe(map((res) => res.value.total));
  }

  processed(kind: InboxKind, id: string): Observable<void> {
    return this.http.post<ApiResult>(`${this.inboxUrl}/${kind}/${id}/processed`, {}).pipe(map(() => undefined));
  }

  /** Una nota acepta null («Sin elemento»); una tarea necesita un elemento. */
  setArea(kind: InboxKind, id: string, areaId: string | null): Observable<void> {
    return this.http.post<ApiResult>(`${this.inboxUrl}/${kind}/${id}/area`, { areaId }).pipe(map(() => undefined));
  }

  /** Devuelve el id de la tarea creada. */
  toTask(noteId: string, areaId: string): Observable<string> {
    return this.http
      .post<ApiResult<string>>(`${this.inboxUrl}/note/${noteId}/to-task`, { areaId })
      .pipe(map((res) => res.value));
  }

  review(): Observable<ReviewView> {
    return this.http.get<ApiResult<ReviewView>>(this.reviewUrl).pipe(map((res) => res.value));
  }

  /** El paso «Dinero»: aparte, porque espera a Kash. */
  reviewMoney(): Observable<ReviewMoney> {
    return this.http.get<ApiResult<ReviewMoney>>(`${this.reviewUrl}/money`).pipe(map((res) => res.value));
  }

  /** Devuelve el momento registrado como última revisión. */
  completeReview(): Observable<string> {
    return this.http.post<ApiResult<string>>(`${this.reviewUrl}/complete`, {}).pipe(map((res) => res.value));
  }
}
