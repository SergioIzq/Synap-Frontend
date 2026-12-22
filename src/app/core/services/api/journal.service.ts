import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, JournalDayView, JournalEntry, JournalItem, JournalListView, JournalMood } from '../../models';

/** /api/journal (specs/diario). La API omite los campos nulos: aquí se completan. */
@Injectable({ providedIn: 'root' })
export class JournalService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/journal`;

  /** Sin fechas, el mes actual del usuario. */
  list(range?: { from: string; to: string }): Observable<JournalListView> {
    return this.http
      .get<ApiResult<JournalListView>>(this.apiUrl, { params: { ...range } })
      .pipe(map(({ value }) => ({ today: value.today, items: value.items.map(withMood) })));
  }

  search(text: string): Observable<JournalItem[]> {
    return this.http
      .get<ApiResult<JournalItem[]>>(`${this.apiUrl}/search`, { params: { q: text } })
      .pipe(map(({ value }) => value.map(withMood)));
  }

  get(day: string): Observable<JournalDayView> {
    return this.http
      .get<ApiResult<JournalDayView>>(`${this.apiUrl}/${day}`)
      .pipe(map(({ value }) => ({ ...value, entry: value.entry ? withMood(value.entry) : null })));
  }

  save(day: string, input: { text: string; mood: JournalMood | null }): Observable<JournalEntry> {
    return this.http.put<ApiResult<JournalEntry>>(`${this.apiUrl}/${day}`, input).pipe(map(({ value }) => withMood(value)));
  }

  delete(day: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${day}`).pipe(map(() => undefined));
  }
}

function withMood<T extends { mood: JournalMood | null }>(item: T): T {
  return { ...item, mood: item.mood ?? null };
}
