/** Un calendario tal como lo usa la web (ya traducido desde la respuesta de la API). */
export interface CalendarDto {
  id: string;
  name: string;
  /** Color efectivo: el elegido por el usuario o, si no, el del servidor. */
  color: string;
  /** Ámbito raíz al que está ligado; null si no tiene o si ese ámbito está archivado. */
  areaId: string | null;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastSyncError?: string | null;
}

export interface CalendarListResponse {
  calendars: CalendarDto[];
}

/** Un evento tal como lo usa la web; `start`/`end` son ISO con zona (UTC). */
export interface CalendarEventDto {
  id: string;
  calendarId: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  /** Fecha (yyyy-MM-dd) de un evento de todo el día. */
  date: string | null;
  location: string | null;
  description: string | null;
  recurring: boolean;
  color: string;
  areaId: string | null;
  areaName: string | null;
}

export interface CalendarEventsResponse {
  events: CalendarEventDto[];
}

// ---- Contrato de la API (CalendarQueries.cs) ----

export interface ApiCalendarSummary {
  id: string;
  name: string;
  effectiveColor: string;
  color: string | null;
  areaId: string | null;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
}

export interface ApiCalendarListResponse {
  calendars: ApiCalendarSummary[];
}

export interface ApiCalendarEvent {
  title: string;
  startUtc: string;
  endUtc: string | null;
  isAllDay: boolean;
  allDayDate: string | null;
  isRecurring: boolean;
  location: string | null;
  description: string | null;
  calendarId: string | null;
  areaId: string | null;
  areaName: string | null;
  color: string;
}

export interface ApiCalendarEventsResponse {
  events: ApiCalendarEvent[];
  lastSyncedAt: string | null;
  needsReconnect: boolean;
  syncFailing: boolean;
}

export interface PatchCalendarRequest {
  /** Id de un ámbito raíz, o cadena vacía para dejar el calendario sin ámbito. */
  areaId?: string;
  color?: string;
  enabled?: boolean;
}

/** Filtro de ámbito de la vista Calendario: {@link ALL_AREAS} o el id de un ámbito raíz. */
export type CalendarAreaFilter = string;

export const ALL_AREAS: CalendarAreaFilter = 'all';
