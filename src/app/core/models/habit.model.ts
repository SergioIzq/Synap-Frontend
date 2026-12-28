/** Un hábito de GET /api/habits (specs/habitos, habitos design.md D3). */
export interface Habit {
  id: string;
  name: string;
  /** Nombre de PrimeIcons sin `pi-`, de la misma paleta que los elementos. */
  icon: string | null;
  color: string | null;
  frequency: 'daily' | 'weekdays';
  /** 0 (domingo) a 6 (sábado), como `Date.getDay()`. */
  days: number[];
  /** «yyyy-MM-dd», el día local en que se creó. */
  createdOn: string;
  archivedAt: string | null;
  scheduledToday: boolean;
  doneToday: boolean;
  currentStreak: number;
  bestStreak: number;
  /** Null sin días programados transcurridos. */
  completionRate: number | null;
  /** Días marcados de las últimas 8 semanas, «yyyy-MM-dd». */
  checks: string[];
}

/** GET /api/habits: el día local del usuario y sus hábitos. */
export interface HabitsView {
  date: string;
  items: Habit[];
}

/** Alta y edición; `days` null es diario. */
export interface HabitInput {
  name: string;
  icon: string | null;
  color: string | null;
  days: number[] | null;
}

/** Hoy y los 7 días anteriores (specs/habitos «Marcar y desmarcar un día»). */
export const HABIT_CHECK_WINDOW_DAYS = 7;
export const HABIT_HISTORY_WEEKS = 8;

/** De lunes a domingo, para el selector y la cuadrícula. */
export const WEEK_DAYS: readonly { value: number; short: string; label: string }[] = [
  { value: 1, short: 'L', label: 'Lunes' },
  { value: 2, short: 'M', label: 'Martes' },
  { value: 3, short: 'X', label: 'Miércoles' },
  { value: 4, short: 'J', label: 'Jueves' },
  { value: 5, short: 'V', label: 'Viernes' },
  { value: 6, short: 'S', label: 'Sábado' },
  { value: 0, short: 'D', label: 'Domingo' },
];

/** «Todos los días» o «L, X, V». */
export function habitFrequencyLabel(habit: Pick<Habit, 'frequency' | 'days'>): string {
  if (habit.frequency === 'daily') return 'Todos los días';
  return WEEK_DAYS.filter((d) => habit.days.includes(d.value)).map((d) => d.short).join(', ');
}

/** Un «yyyy-MM-dd» como fecha local, sin desfase de zona. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDay(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const date = parseDay(day);
  date.setDate(date.getDate() + n);
  return formatDay(date);
}

/** Estado de un día en la cuadrícula. */
export type HabitDayState = 'done' | 'missed' | 'pending' | 'off' | 'before' | 'future';

/**
 * Cómo se pinta un día: cumplido, fallado (programado, pasado y sin marcar), pendiente (hoy sin
 * marcar), no programado, anterior a su creación, y programado en el futuro.
 */
export function habitDayState(habit: Habit, day: string, today: string): HabitDayState {
  if (habit.checks.includes(day)) return 'done';
  if (day < habit.createdOn) return 'before';
  if (!habit.days.includes(parseDay(day).getDay())) return 'off';
  if (day > today) return 'future';
  return day === today ? 'pending' : 'missed';
}

/** Si la API admite marcar o desmarcar ese día (mismas reglas que el servidor). */
export function canMarkHabitDay(habit: Habit, day: string, today: string): boolean {
  return (
    !habit.archivedAt &&
    day <= today &&
    day >= addDays(today, -HABIT_CHECK_WINDOW_DAYS) &&
    day >= habit.createdOn &&
    habit.days.includes(parseDay(day).getDay())
  );
}

/**
 * Las semanas de un hábito, de lunes a domingo: desde la de su creación, como mucho las 8 últimas,
 * hasta la de hoy, que siempre está.
 */
export function habitGridWeeks(today: string, createdOn: string): string[][] {
  const date = parseDay(today);
  const offsetToMonday = (date.getDay() + 6) % 7;
  const lastMonday = addDays(today, -offsetToMonday);
  return Array.from({ length: HABIT_HISTORY_WEEKS }, (_, w) => addDays(lastMonday, (w + 1 - HABIT_HISTORY_WEEKS) * 7))
    .filter((monday) => monday === lastMonday || addDays(monday, 6) >= createdOn)
    .map((monday) => Array.from({ length: 7 }, (_, d) => addDays(monday, d)));
}
