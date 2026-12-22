import { WEEK_DAYS, addDays, parseDay } from './habit.model';

export type JournalMood = 'veryBad' | 'bad' | 'neutral' | 'good' | 'veryGood';

/** La entrada de un día (specs/diario). `day` es «yyyy-MM-dd». */
export interface JournalEntry {
  day: string;
  text: string;
  mood: JournalMood | null;
}

/** GET /api/journal/{day}: `entry` es null si ese día no tiene entrada. */
export interface JournalDayView {
  today: string;
  day: string;
  entry: JournalEntry | null;
}

/** Una entrada en el mes o en la búsqueda, con un fragmento de su texto. */
export interface JournalItem {
  day: string;
  mood: JournalMood | null;
  excerpt: string;
}

/** GET /api/journal: el día local del usuario y las entradas del intervalo. */
export interface JournalListView {
  today: string;
  items: JournalItem[];
}

export const JOURNAL_MAX_TEXT = 20_000;
export const JOURNAL_MIN_QUERY = 2;

/** De peor a mejor. La cara cambia de forma además de color: el ánimo no depende solo del color. */
export const JOURNAL_MOODS: readonly { value: JournalMood; label: string; face: string }[] = [
  { value: 'veryBad', label: 'Muy mal', face: '😢' },
  { value: 'bad', label: 'Mal', face: '🙁' },
  { value: 'neutral', label: 'Normal', face: '😐' },
  { value: 'good', label: 'Bien', face: '🙂' },
  { value: 'veryGood', label: 'Muy bien', face: '😄' },
];

export function journalMood(mood: JournalMood | null) {
  return JOURNAL_MOODS.find((m) => m.value === mood) ?? null;
}

/** «2026-12-22» → «2026-12». */
export const monthOf = (day: string): string => day.slice(0, 7);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${(index % 12 + 1).toString().padStart(2, '0')}`;
}

/** Los días de un mes y cuántos huecos van antes del primero, con la semana empezando en lunes. */
export function monthDays(month: string): { offset: number; days: string[] } {
  const first = `${month}-01`;
  const days: string[] = [];
  for (let day = first; monthOf(day) === month; day = addDays(day, 1)) days.push(day);
  return { offset: WEEK_DAYS.findIndex((d) => d.value === parseDay(first).getDay()), days };
}

/** Si es un «yyyy-MM-dd» que existe. */
export function isDay(value: string | null | undefined): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0002' && addDays(value, 0) === value;
}

/** «martes, 22 de diciembre de 2026». */
export function dayLabel(day: string): string {
  return parseDay(day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
