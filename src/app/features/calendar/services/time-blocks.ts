import { HabitOccurrence, durationLabel, habitRange } from '../../../core/models';
import { utcIsoToLocalInput } from '../../../core/utils/dates';
import { CalendarDto, CalendarEventDto } from './calendar.models';

const LAST_CALENDAR_KEY = 'time_block_calendar';
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];

export interface TimeRange {
  start: Date;
  end: Date;
}

/** La siguiente media hora en punto, como valores de los selectores de fecha y hora. */
export function nextHalfHour(now: Date): { day: string; time: string } {
  const next = new Date(now);
  next.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0);
  return toInputs(next.toISOString());
}

export function toInputs(iso: string): { day: string; time: string } {
  const [day, time] = utcIsoToLocalInput(iso).split('T');
  return { day, time };
}

/** El rato elegido, o null si falta el día o la hora. La duración es real aunque cambie la hora oficial. */
export function toRange(day: string, time: string, minutes: number): TimeRange | null {
  const start = new Date(`${day}T${time}`);
  if (!day || !time || Number.isNaN(start.getTime())) return null;
  return { start, end: new Date(start.getTime() + minutes * 60_000) };
}

/** Las duraciones del selector, más la que ya tenga el bloque si es otra. */
export function durationOptions(current: number): { label: string; value: number }[] {
  return [...new Set([...DURATIONS, current])]
    .sort((a, b) => a - b)
    .map((value) => ({ value, label: durationLabel(value) }));
}

/** El calendario ligado al ámbito de la tarea; si no, el último usado aquí; si no, el primero. */
export function proposedCalendar(active: CalendarDto[], rootAreaId: string | undefined): string | null {
  const linked = rootAreaId ? active.find((c) => c.areaId === rootAreaId) : undefined;
  const last = lastCalendar();
  return (linked ?? active.find((c) => c.id === last) ?? active[0])?.id ?? null;
}

function lastCalendar(): string | null {
  try {
    return localStorage.getItem(LAST_CALENDAR_KEY);
  } catch {
    return null;
  }
}

export function rememberCalendar(id: string): void {
  try { localStorage.setItem(LAST_CALENDAR_KEY, id); } catch { /* ignore */ }
}

/** Algo con lo que puede coincidir un rato: un evento o un hábito con hora. */
export type BusyItem = Pick<CalendarEventDto, 'calendarId' | 'title' | 'start' | 'end'>;

/** Los hábitos con hora y sin cumplir que coinciden con el rato. */
export function overlappingHabits(habits: HabitOccurrence[], { start, end }: TimeRange): BusyItem[] {
  return habits.flatMap((habit) => {
    const range = habit.done ? null : habitRange(habit.day, habit);
    return range && range.start < end && range.end > start
      ? [{ calendarId: 'habits', title: habit.name, start: range.start.toISOString(), end: range.end.toISOString() }]
      : [];
  });
}

/**
 * Los eventos con hora que coinciden con el rato, sin contar el bloque que se mueve ni los ratos de los
 * elementos que acepta `isOwnArea` (los del ámbito de la tarea, donde se quiere que caiga).
 */
export function overlapping(
  events: CalendarEventDto[],
  { start, end }: TimeRange,
  movingId: string | null,
  isOwnArea: (areaId: string) => boolean = () => false,
): CalendarEventDto[] {
  return events
    .filter((e) => !e.allDay && !(movingId && (e.block ?? e.areaBlock)?.eventId === movingId))
    .filter((e) => !(e.areaBlock && !e.areaBlock.archived && isOwnArea(e.areaBlock.areaId)))
    .filter((e) => new Date(e.start) < end && new Date(e.end) > start);
}
