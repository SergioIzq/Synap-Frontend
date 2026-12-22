import { DayPlan, PlanItem, TodayEvent, TodayTask } from '../../../core/models';
import { CalendarDto, TimeBlock } from '../../calendar/services/calendar.models';

/** Datos de prueba del plan, compartidos por los tests del store y de la página. */
export const DATE = '2027-01-14';

/** Un instante UTC sin zona, como los da la API, a partir de la hora local. */
export const utc = (time: string, date = DATE) => new Date(`${date}T${time}`).toISOString().replace(/\.\d{3}Z$/, '');

export const planTask = (id: string, over: Partial<TodayTask> = {}): TodayTask => ({
  id, title: `Tarea ${id}`, status: 'todo', priority: 'medium', dueDate: DATE, areaId: 'web', areaName: 'Web', areaColor: null,
  checklistDone: 0, checklistTotal: 0, rootAreaId: 'montrel', rootAreaName: 'Montrel', ...over,
});

export const planItem = (id: string, from: string, to: string, over: Partial<PlanItem> = {}): PlanItem => ({
  task: planTask(id), startUtc: utc(from), endUtc: utc(to),
  minutes: (Date.parse(`${DATE}T${to}`) - Date.parse(`${DATE}T${from}`)) / 60_000, durationAssumed: false, ...over,
});

export const planEvent = (title: string, from: string, to: string, over: Partial<TodayEvent> = {}): TodayEvent => ({
  title, startUtc: utc(from), endUtc: utc(to), allDay: false, location: null, calendarName: 'Trabajo', calendarColor: null,
  areaId: null, areaName: null, ...over,
});

export const dayPlan = (over: Partial<DayPlan> = {}): DayPlan => ({
  date: DATE, items: [], unplaced: { items: [], total: 0 }, alreadyReserved: 0, events: [],
  calendar: { lastSyncedAt: utc('08:00'), isStale: false, needsReconnect: false }, ...over,
});

export const planCalendar = (id: string, over: Partial<CalendarDto> = {}): CalendarDto => ({
  id, name: id, color: '#3b82f6', areaId: null, enabled: true, lastSyncedAt: null, ...over,
});

export const reservedBlock = (body: { calendarId: string; startUtc: string; endUtc: string }): TimeBlock => ({
  eventId: `fila-${body.startUtc}`, calendarId: body.calendarId, calendarName: body.calendarId, color: '#3b82f6',
  start: body.startUtc, end: body.endUtc, allDay: false, recurring: false, movable: true,
});
