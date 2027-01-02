import {
  TodayCalendarState, TodayEvent, TodayHabit, TodayReminder, TodaySession, TodayView, areaTone, focusLabel, habitRange, habitTimeLabel, pomodoros,
} from '../../core/models';
import { formatDateTime, parseApiDate } from '../../core/utils/dates';

/** La línea cubre al menos estas horas (specs/vista-hoy «Línea de tiempo del día»). */
const FIRST_HOUR = 8;
const LAST_HOUR = 22;
/** Lo que ocupa como mínimo un elemento, en % de la línea, para que quepa su título. */
export const MIN_WIDTH = 14;

export interface ThreadItem {
  kind: 'event' | 'reminder' | 'habit' | 'focus';
  title: string;
  time: string;
  /** Su calendario y su lugar, o la nota del recordatorio. */
  details: string[];
  color: string | null;
  start: number;
  /** Ha terminado; un hábito, solo si está cumplido. */
  done: boolean;
  lane: number;
  /** El hueco del elemento, en % de la línea. */
  left: number;
  width: number;
  /** La barra dentro de ese hueco, en % del hueco: cerca del final, el hueco empieza antes que ella. */
  barLeft: number;
  barWidth: number;
  /** Los pomodoros que agrupa. */
  sessions?: TodaySession[];
}

export interface DayThread {
  items: ThreadItem[];
  allDay: TodayEvent[];
  hours: { label: string; left: number }[];
  /** La hora actual en %, o null si la vista no es del día de este dispositivo. */
  now: number | null;
}

export function localDay(date: Date): string {
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function clock(date: Date | number): string {
  return new Date(date).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

/** Separación máxima entre dos pomodoros para verse como uno solo. */
const GROUP_GAP_MS = 30 * 60_000;

/** Une los seguidos de la misma tarea y el mismo elemento (sesiones-pomodoro design.md D8). */
export function groupSessions(sessions: readonly TodaySession[]): TodaySession[][] {
  const time = (value: string) => parseApiDate(value).getTime();
  const groups: TodaySession[][] = [];
  for (const session of [...sessions].sort((a, b) => time(a.startUtc) - time(b.startUtc))) {
    const last = groups.at(-1)?.at(-1);
    const follows =
      last && last.areaId === session.areaId && (last.taskId ?? null) === (session.taskId ?? null) &&
      time(session.startUtc) - time(last.endUtc) <= GROUP_GAP_MS;
    if (follows) groups.at(-1)!.push(session);
    else groups.push([session]);
  }
  return groups;
}

/**
 * Coloca el día en la línea. Se mide en tiempo real y no en horas de reloj, así que un día de 23 o
 * de 25 horas también queda bien.
 */
export function buildDayThread(
  events: readonly TodayEvent[], reminders: readonly TodayReminder[], habits: readonly TodayHabit[], day: string, now: Date,
  sessions: readonly TodaySession[] = [],
): DayThread {
  const [year, month, date] = day.split('-').map(Number);
  const at = (hour: number) => new Date(year, month - 1, date, hour).getTime();
  const dayStart = at(0);
  const dayEnd = at(24);
  const clip = (time: number) => Math.min(Math.max(time, dayStart), dayEnd);

  const timed = [
    ...events
      .filter((event) => !event.allDay)
      .map((event) => {
        const from = parseApiDate(event.startUtc).getTime();
        const to = parseApiDate(event.endUtc).getTime();
        return {
          kind: 'event' as const,
          title: event.title || '(sin título)',
          time: eventTime(from, to, dayStart, dayEnd),
          details: [event.calendarName, event.location].filter((text): text is string => !!text),
          color: event.calendarColor,
          start: clip(from),
          end: clip(Math.max(from, to)),
          done: to <= now.getTime(),
        };
      }),
    ...reminders.map((reminder) => {
      const due = parseApiDate(reminder.dueAt).getTime();
      return {
        kind: 'reminder' as const,
        title: reminder.text,
        time: clock(due),
        details: reminder.noteTitle ? [reminder.noteTitle] : [],
        color: null,
        start: clip(due),
        end: clip(due),
        done: due <= now.getTime(),
      };
    }),
    ...habits.flatMap((habit) => {
      const range = habitRange(day, habit);
      if (!range) return [];
      return [{
        kind: 'habit' as const,
        title: habit.name,
        time: habitTimeLabel(habit),
        details: [],
        color: areaTone(habit.color ?? null),
        start: range.start.getTime(),
        end: range.end.getTime(),
        done: habit.doneToday,
      }];
    }),
    ...groupSessions(sessions).map((group) => {
      const [first] = group;
      const from = parseApiDate(first.startUtc).getTime();
      const to = parseApiDate(group.at(-1)!.endUtc).getTime();
      // Lo dedicado, no lo que mide la barra: esta incluye pausas y descansos.
      const worked = focusLabel(group.reduce((sum, session) => sum + session.workedSeconds, 0));
      return {
        kind: 'focus' as const,
        title: first.taskTitle || first.areaName,
        time: eventTime(from, to, dayStart, dayEnd),
        details: [group.length > 1 ? `${pomodoros(group.length)}, ${worked}` : worked, ...(first.taskTitle ? [first.areaName] : [])],
        color: areaTone(first.areaColor ?? null),
        start: clip(from),
        end: clip(to),
        done: true,
        sessions: group,
      };
    }),
  ].sort((a, b) => a.start - b.start || a.end - b.end);

  let firstHour = FIRST_HOUR;
  while (firstHour > 0 && timed.some((item) => item.start < at(firstHour))) firstHour--;
  let lastHour = LAST_HOUR;
  while (lastHour < 24 && timed.some((item) => item.end > at(lastHour))) lastHour++;
  const from = at(firstHour);
  const length = at(lastHour) - from;
  const percent = (time: number) => ((time - from) / length) * 100;

  /** Dónde queda libre cada carril. */
  const lanes: number[] = [];
  const items = timed.map(({ end, ...item }) => {
    const barStart = percent(item.start);
    const barWidth = percent(end) - barStart;
    const width = Math.max(barWidth, MIN_WIDTH);
    const left = Math.min(barStart, 100 - width);
    // El margen absorbe el redondeo: dos eventos seguidos comparten carril.
    let lane = lanes.findIndex((free) => free <= left + 0.001);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = left + width;
    return { ...item, lane, left, width, barLeft: ((barStart - left) / width) * 100, barWidth: (barWidth / width) * 100 };
  });

  const step = lastHour - firstHour > 16 ? 3 : 2;
  const hours = [];
  for (let hour = firstHour; hour <= lastHour; hour += step) hours.push({ label: `${hour}`, left: percent(at(hour)) });

  return {
    items,
    allDay: events.filter((event) => event.allDay),
    hours,
    now: localDay(now) === day ? Math.min(Math.max(percent(now.getTime()), 0), 100) : null,
  };
}

export function eventTime(from: number, to: number, dayStart: number, dayEnd: number): string {
  if (from < dayStart && to > dayEnd) return 'Todo el día';
  if (from < dayStart) return `Hasta las ${clock(to)}`;
  if (to > dayEnd) return `Desde las ${clock(from)}`;
  return to > from ? `${clock(from)} a ${clock(to)}` : clock(from);
}

/** El aviso de que la copia del calendario está atrasada, o vacío si está al día. */
export function calendarStaleNotice(calendar: TodayCalendarState | null): string {
  if (!calendar?.isStale) return '';
  const since = calendar.lastSyncedAt ? `desde el ${formatDateTime(calendar.lastSyncedAt)}` : 'todavía';
  return calendar.needsReconnect
    ? `El calendario no se sincroniza ${since}: vuelve a conectarlo en Configuración.`
    : `El calendario no se sincroniza ${since}.`;
}

const WORDS = ['cero', '', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];
const count = (n: number, one: string, many: string) => (n === 1 ? one : `${WORDS[n] ?? n} ${many}`);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** «Te quedan dos eventos y cuatro tareas. Dos ya han vencido.» (specs/vista-hoy «Resumen del día»). */
export function daySummary(view: TodayView, now: Date): string {
  // Lo que no cabe en la consulta se cuenta como pendiente: no se sabe si ya ha pasado.
  const events =
    view.events.total - view.events.items.filter((event) => !event.allDay && parseApiDate(event.endUtc) <= now).length;
  const overdue = view.overdue.total;
  const tasks = overdue + view.dueToday.total - view.dueToday.items.filter((task) => task.status === 'done').length;
  if (events + tasks === 0) return 'No te queda ningún evento ni ninguna tarea para hoy.';

  const parts = [
    ...(events ? [count(events, 'un evento', 'eventos')] : []),
    ...(tasks ? [count(tasks, 'una tarea', 'tareas')] : []),
  ];
  const left = `${events + tasks === 1 ? 'Te queda' : 'Te quedan'} ${parts.join(' y ')}.`;
  if (!overdue) return left;
  if (tasks === 1) return `${left} La tarea ya ha vencido.`;
  return `${left} ${overdue === 1 ? 'Una ya ha' : `${capitalize(WORDS[overdue] ?? `${overdue}`)} ya han`} vencido.`;
}
