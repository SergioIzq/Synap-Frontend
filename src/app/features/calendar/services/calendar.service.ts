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
  CalendarDto,
  CalendarEventDto,
  CalendarEventsResponse,
  CalendarListResponse,
  ALL_AREAS,
  CalendarAreaFilter,
  PatchCalendarRequest,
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
  };
}
