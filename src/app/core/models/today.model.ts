import { HabitTime } from './habit.model';
import { TaskSummary } from './task.model';

/** Una sección de «Hoy»: lo que se enseña y cuántos hay en total (vista-hoy design.md D1). */
export interface TodaySection<T> {
  items: T[];
  total: number;
}

/** Una tarea de «Hoy», con el ámbito raíz al que pertenece su elemento. */
export interface TodayTask extends Omit<TaskSummary, 'createdAt'> {
  rootAreaId: string;
  rootAreaName: string;
}

export interface TodayEvent {
  title: string;
  /** Instantes UTC sin zona, tal como los da la API. */
  startUtc: string;
  endUtc: string;
  allDay: boolean;
  location: string | null;
  calendarName: string | null;
  calendarColor: string | null;
  areaId: string | null;
  areaName: string | null;
}

/** El estado de la copia de calendarios; null en la respuesta si no hay ninguno conectado. */
export interface TodayCalendarState {
  lastSyncedAt: string | null;
  isStale: boolean;
  needsReconnect: boolean;
}

export interface TodayReminder {
  id: string;
  text: string;
  dueAt: string;
  noteTitle: string | null;
}

export interface TodayResurfacedNote {
  id: string;
  title: string | null;
  snippet: string | null;
  dormantForDays: number;
  anchorId: string;
  anchorTitle: string | null;
}

/** Un hábito programado hoy (specs/vista-hoy). Sin hora, la API no la envía. */
export interface TodayHabit extends Partial<HabitTime> {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  doneToday: boolean;
  currentStreak: number;
}

/** Un pomodoro terminado de hoy (specs/sesiones-pomodoro). Instantes UTC sin zona. */
export interface TodaySession {
  id: string;
  startUtc: string;
  endUtc: string;
  workedSeconds: number;
  complete: boolean;
  taskId?: string | null;
  taskTitle?: string | null;
  areaId: string;
  areaName: string;
  areaColor?: string | null;
}

/** GET /api/today. */
export interface TodayView {
  /** El día local del usuario, «yyyy-MM-dd». */
  date: string;
  areaId: string | null;
  overdue: TodaySection<TodayTask>;
  events: TodaySection<TodayEvent>;
  calendar: TodayCalendarState | null;
  dueToday: TodaySection<TodayTask>;
  inProgress: TodaySection<TodayTask>;
  reminders: TodaySection<TodayReminder>;
  resurfacedNote: TodayResurfacedNote | null;
  /** Vacía con filtro de ámbito. Opcional para una API anterior a los hábitos. */
  habits?: TodaySection<TodayHabit>;
  /** Los pomodoros terminados. Opcional para una API anterior a ellos. */
  sessions?: TodaySection<TodaySession>;
}

/** GET /api/today/money: los avisos de Kash (specs/vista-hoy «Sección Dinero en Hoy»). */
export interface TodayMoney {
  status: 'not_connected' | 'needs_reconnect' | 'unavailable' | 'ok';
  /** Solo con «ok». */
  notices?: {
    accounts: { name: string; firstNegativeOn: string; lowestBalance: number }[];
    charges: { concept: string; amount: number; isToday: boolean }[];
    budgets: { category: string; spent: number; limit: number }[];
    priceIncreases: { concept: string; previousAmount: number; newAmount: number }[];
  };
  webUrl?: string;
}

/** True si la sección «Dinero» tiene algo que decir: un aviso, o que Kash no se ha podido leer. */
export function hasMoney(money: TodayMoney | null): money is TodayMoney {
  if (!money || money.status === 'not_connected') return false;
  if (money.status !== 'ok') return true;
  const n = money.notices;
  return !!n && n.accounts.length + n.charges.length + n.budgets.length + n.priceIncreases.length > 0;
}

/** El filtro de ámbito de «Hoy»: null es «Todos». */
export type TodayAreaFilter = string | null;

/** True si la vista no tiene nada que enseñar en ninguna sección. */
export function isTodayEmpty(view: TodayView): boolean {
  return (
    view.overdue.total === 0 &&
    view.events.total === 0 &&
    view.dueToday.total === 0 &&
    view.inProgress.total === 0 &&
    view.reminders.total === 0 &&
    (view.habits?.total ?? 0) === 0 &&
    (view.sessions?.total ?? 0) === 0 &&
    !view.resurfacedNote
  );
}

/** El día siguiente a un «yyyy-MM-dd», en el mismo formato. */
export function nextDayIso(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const next = new Date(year, month - 1, date + 1);
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}
