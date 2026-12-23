import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, Goal, GoalInput, GoalMeasure, KashGoalOptions, KashGoalsSync } from '../../models';

/** Los objetivos de los elementos (specs/objetivos, objetivos-en-ambitos design.md D4). */
@Injectable({ providedIn: 'root' })
export class GoalService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/goals`;

  list(areaId: string): Observable<Goal[]> {
    return this.http.get<ApiResult<Goal[]>>(this.areaUrl(areaId)).pipe(map((res) => res.value.map(withNulls)));
  }

  /** La forma de medir solo se elige al crear. */
  create(areaId: string, measure: GoalMeasure, input: GoalInput): Observable<string> {
    return this.http.post<ApiResult<string>>(this.areaUrl(areaId), { measure, ...input }).pipe(map((res) => res.value));
  }

  update(id: string, input: GoalInput): Observable<void> {
    return this.http.put<ApiResult>(`${this.apiUrl}/${id}`, input).pipe(map(() => undefined));
  }

  setValue(id: string, value: number): Observable<void> {
    return this.http.put<ApiResult>(`${this.apiUrl}/${id}/value`, { value }).pipe(map(() => undefined));
  }

  setAchieved(id: string, achieved: boolean): Observable<void> {
    return this.http.post<ApiResult>(`${this.apiUrl}/${id}/${achieved ? 'achieve' : 'reopen'}`, null).pipe(map(() => undefined));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
  }

  /** Los ahorros de Kash que se pueden vincular (objetivos-con-ahorro-kash). */
  kashGoals(): Observable<KashGoalOptions> {
    return this.http
      .get<ApiResult<KashGoalOptions>>(`${this.apiUrl}/kash`)
      .pipe(map((res) => ({ ...res.value, goals: res.value.goals.map((g) => ({ ...g, deadline: g.deadline ?? null })) })));
  }

  /** Trae de Kash los valores de los objetivos vinculados del elemento. */
  syncKash(areaId: string): Observable<KashGoalsSync> {
    return this.http.post<ApiResult<KashGoalsSync>>(`${this.areaUrl(areaId)}/kash-sync`, null).pipe(map((res) => res.value));
  }

  unlinkKash(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}/kash`).pipe(map(() => undefined));
  }

  private areaUrl(areaId: string): string {
    return `${environment.apiUrl}/areas/${areaId}/goals`;
  }
}

/** El servidor puede no enviar los campos nulos: aquí quedan siempre como null. */
function withNulls(goal: Goal): Goal {
  return {
    ...goal,
    description: goal.description ?? null,
    targetDate: goal.targetDate ?? null,
    startValue: goal.startValue ?? null,
    currentValue: goal.currentValue ?? null,
    targetValue: goal.targetValue ?? null,
    unit: goal.unit ?? null,
    tasks: goal.tasks ?? [],
    achievedAt: goal.achievedAt ?? null,
    kashGoalId: goal.kashGoalId ?? null,
    kashSyncedAt: goal.kashSyncedAt ?? null,
  };
}
