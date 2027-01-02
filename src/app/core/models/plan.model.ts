import { TodayCalendarState, TodayEvent, TodaySection, TodayTask } from './today.model';

/** Una tarea colocada en el plan (specs/planificacion-del-dia). Instantes UTC sin zona, como los da la API. */
export interface PlanItem {
  task: TodayTask;
  startUtc: string;
  endUtc: string;
  minutes: number;
  /** La tarea no está estimada y se le ha supuesto una hora. */
  durationAssumed: boolean;
  /** Lo ya dedicado, que el plan descuenta. Opcional para una API anterior a los pomodoros. */
  focusedSeconds?: number;
}

/** Una candidata que no cabe en ningún hueco. */
export interface PlanUnplaced {
  task: TodayTask;
  minutes: number;
  durationAssumed: boolean;
  /** Lo ya dedicado, que el plan descuenta. Opcional para una API anterior a los pomodoros. */
  focusedSeconds?: number;
}

/** Un hábito con hora que ocupa tiempo ese día. Instantes UTC sin zona. */
export interface PlanHabit {
  id: string;
  name: string;
  color?: string | null;
  startUtc: string;
  endUtc: string;
}

/** Un evento del día; con `reservedAreaId`, el rato reservado para ese elemento. */
export interface PlanEvent extends TodayEvent {
  reservedAreaId?: string | null;
}

/** GET /api/plan. */
export interface DayPlan {
  /** «yyyy-MM-dd». */
  date: string;
  items: PlanItem[];
  unplaced: TodaySection<PlanUnplaced>;
  /** Cuántas quedan fuera por tener ya tiempo reservado, ese día u otro antes de vencer. */
  alreadyReserved: number;
  events: PlanEvent[];
  /** Opcional para una API anterior a los hábitos con hora. */
  habits?: PlanHabit[];
  /** null si no hay ningún calendario conectado. */
  calendar: TodayCalendarState | null;
}

/** El horario del plan, en horas locales «HH:mm». */
export interface PlanHours {
  from: string;
  to: string;
  hasBreak: boolean;
  breakFrom: string;
  breakTo: string;
}

/** Lo que se pide a GET /api/plan/slot: el primer rato libre donde cabe una duración. */
export interface SlotRequest {
  minutes: number;
  hours: PlanHours;
  weekends: boolean;
  dueDate?: string | null;
  /** Desde cuándo se busca; ahora si falta. */
  after?: Date;
  /** El bloque que se mueve, que no cuenta como ocupado. */
  ignoreEventId?: string;
  /** El elemento de la tarea: los ratos reservados para él o un ancestro cuentan como libres. */
  areaId?: string | null;
}

/** Un hueco libre. Instantes UTC, como los da la API. */
export interface PlanSlot {
  startUtc: string;
  endUtc: string;
  afterDueDate: boolean;
}

/** GET /api/plan/slot. */
export interface FirstSlot {
  /** null si no hay ninguno en los próximos 60 días. */
  slot: PlanSlot | null;
  /** null si no hay ningún calendario conectado. */
  calendar: TodayCalendarState | null;
}

export interface PlanRequest {
  date: string;
  hours: PlanHours;
  areaId: string | null;
}
