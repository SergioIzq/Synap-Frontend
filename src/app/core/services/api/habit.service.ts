import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, Habit, HabitInput, HabitOccurrence, HabitsView } from '../../models';

/**
 * /api/habits (specs/habitos). Marcar y desmarcar devuelven el hábito con sus estadísticas. La API
 * omite los campos nulos: aquí se completan.
 */
@Injectable({ providedIn: 'root' })
export class HabitService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/habits`;

  list(archived = false): Observable<HabitsView> {
    return this.http.get<ApiResult<HabitsView>>(archived ? `${this.apiUrl}/archived` : this.apiUrl).pipe(map(({ value }) => ({ ...value, items: value.items.map(withNulls) })));
  }

  /** Los días de los hábitos activos entre dos «yyyy-MM-dd», ambos incluidos; como mucho 62 días. */
  occurrences(from: string, to: string): Observable<HabitOccurrence[]> {
    return this.http
      .get<ApiResult<HabitOccurrence[]>>(`${this.apiUrl}/occurrences`, { params: { from, to } })
      .pipe(map(({ value }) => value.map((o) => ({
        ...o, icon: o.icon ?? null, color: o.color ?? null, startTime: o.startTime ?? null, durationMinutes: o.durationMinutes ?? null,
      }))));
  }

  create(input: HabitInput): Observable<Habit> {
    return this.http.post<ApiResult<Habit>>(this.apiUrl, input).pipe(map((res) => withNulls(res.value)));
  }

  update(id: string, input: HabitInput): Observable<Habit> {
    return this.http.put<ApiResult<Habit>>(`${this.apiUrl}/${id}`, input).pipe(map((res) => withNulls(res.value)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
  }

  archive(id: string): Observable<Habit> {
    return this.http.post<ApiResult<Habit>>(`${this.apiUrl}/${id}/archive`, {}).pipe(map((res) => withNulls(res.value)));
  }

  restore(id: string): Observable<Habit> {
    return this.http.post<ApiResult<Habit>>(`${this.apiUrl}/${id}/restore`, {}).pipe(map((res) => withNulls(res.value)));
  }

  /** `day` es «yyyy-MM-dd». */
  setDay(id: string, day: string, done: boolean): Observable<Habit> {
    const url = `${this.apiUrl}/${id}/checks/${day}`;
    const request = done ? this.http.put<ApiResult<Habit>>(url, {}) : this.http.delete<ApiResult<Habit>>(url);
    return request.pipe(map((res) => withNulls(res.value)));
  }
}

function withNulls(habit: Habit): Habit {
  return {
    ...habit,
    icon: habit.icon ?? null,
    color: habit.color ?? null,
    archivedAt: habit.archivedAt ?? null,
    completionRate: habit.completionRate ?? null,
    startTime: habit.startTime ?? null,
    durationMinutes: habit.durationMinutes ?? null,
  };
}
