import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult } from '../../../core/models/auth.model';
import { parseApiDate } from '../../../core/utils/dates';
import {
  ApiCalendarEvent,
  ApiCalendarEventsResponse,
  ApiCalendarListResponse,
  ApiCalendarSummary,
  ApiTimeBlock,
  CalendarDto,
  CalendarEventDto,
  CalendarEventsResponse,
  CalendarListResponse,
  ALL_AREAS,
  CalendarAreaFilter,
  PatchCalendarRequest,
  ReserveBlockRequest,
  TimeBlock,
} from './calendar.models';

@Injectable({ providedIn: 'root' })
export class CalendarService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/calendar`;

  listCalendars(): Observable<ApiResult<CalendarListResponse>> {
    return this.http.get<ApiResult<ApiCalendarListResponse>>(`${this.base}/calendars`).pipe(
      map((res) => mapValue(res, (v) => ({ calendars: (v.calendars ?? []).map(toCalendar) }))),
    );
  }

  patchCalendar(id: string, body: PatchCalendarRequest): Observable<void> {
    return this.http.patch<void>(`${this.base}/calendars/${id}`, body);
  }

  listEvents(from: Date, to: Date, area?: CalendarAreaFilter): Observable<ApiResult<CalendarEventsResponse>> {
    const params: Record<string, string> = {
      from: from.toISOString(),
      to: to.toISOString(),
    };
    if (area && area !== ALL_AREAS) params['areaId'] = area;
    return this.http.get<ApiResult<ApiCalendarEventsResponse>>(`${this.base}/events`, { params }).pipe(
      map((res) => mapValue(res, (v) => ({ events: (v.events ?? []).map(toEvent) }))),
    );
  }

  requestSync(): Observable<void> {
    return this.http.post<void>(`${this.base}/sync`, null);
  }

  // ---- Bloques de tiempo (specs/bloques-de-tiempo) ----

  listBlocks(taskId: string): Observable<TimeBlock[]> {
    return this.http.get<ApiResult<ApiTimeBlock[]>>(this.taskBlocks(taskId)).pipe(map((res) => (res.value ?? []).map(toBlock)));
  }

  reserveBlock(taskId: string, body: ReserveBlockRequest): Observable<TimeBlock> {
    return this.http.post<ApiResult<ApiTimeBlock>>(this.taskBlocks(taskId), body).pipe(map((res) => toBlock(res.value)));
  }

  /** Los ratos del propio elemento, sin los de sus descendientes ni los de sus tareas. */
  listAreaBlocks(areaId: string): Observable<TimeBlock[]> {
    return this.http.get<ApiResult<ApiTimeBlock[]>>(this.areaBlocks(areaId)).pipe(map((res) => (res.value ?? []).map(toBlock)));
  }

  reserveAreaBlock(areaId: string, body: ReserveBlockRequest): Observable<TimeBlock> {
    return this.http.post<ApiResult<ApiTimeBlock>>(this.areaBlocks(areaId), body).pipe(map((res) => toBlock(res.value)));
  }

  moveBlock(eventId: string, start: Date, end: Date): Observable<TimeBlock> {
    return this.http
      .put<ApiResult<ApiTimeBlock>>(`${this.base}/blocks/${eventId}`, { startUtc: start.toISOString(), endUtc: end.toISOString() })
      .pipe(map((res) => toBlock(res.value)));
  }

  removeBlock(eventId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/blocks/${eventId}`);
  }

  private taskBlocks(taskId: string): string {
    return `${environment.apiUrl}/tasks/${taskId}/blocks`;
  }

  private areaBlocks(areaId: string): string {
    return `${environment.apiUrl}/areas/${areaId}/blocks`;
  }
}

function mapValue<T, U>(res: ApiResult<T>, fn: (value: T) => U): ApiResult<U> {
  return { ...res, value: res.isSuccess && res.value ? fn(res.value) : (undefined as unknown as U) } as ApiResult<U>;
}

function toCalendar(c: ApiCalendarSummary): CalendarDto {
  return {
    id: c.id,
    name: c.name,
    color: c.effectiveColor || c.color || '#6366f1',
    areaId: c.areaId ?? null,
    enabled: c.enabled,
    lastSyncedAt: c.lastSyncedAt,
    lastSyncError: c.lastSyncError,
  };
}

/** Las fechas llegan sin zona pero en UTC (columnas timestamp sin zona): se normalizan a ISO con Z. */
function toEvent(e: ApiCalendarEvent, index: number): CalendarEventDto {
  const start = parseApiDate(e.startUtc).toISOString();
  const end = e.endUtc ? parseApiDate(e.endUtc).toISOString() : start;
  return {
    id: `${e.calendarId ?? 'cal'}-${e.startUtc}-${index}`,
    calendarId: e.calendarId ?? '',
    title: e.title,
    start,
    end,
    allDay: e.isAllDay,
    date: e.allDayDate,
    location: e.location,
    description: e.description,
    recurring: e.isRecurring,
    color: e.color,
    areaId: e.areaId ?? null,
    areaName: e.areaName ?? null,
    block: e.block ?? null,
    areaBlock: e.areaBlock ?? null,
  };
}

function toBlock(b: ApiTimeBlock): TimeBlock {
  const start = parseApiDate(b.startUtc).toISOString();
  return {
    eventId: b.eventId,
    calendarId: b.calendarId,
    calendarName: b.calendarName,
    color: b.color,
    start,
    end: b.endUtc ? parseApiDate(b.endUtc).toISOString() : start,
    allDay: b.isAllDay,
    recurring: b.isRecurring,
    movable: b.movable,
  };
}
