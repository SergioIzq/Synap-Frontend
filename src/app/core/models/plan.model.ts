import { TodayCalendarState, TodayEvent, TodaySection, TodayTask } from './today.model';

/** Una tarea colocada en el plan (specs/planificacion-del-dia). Instantes UTC sin zona, como los da la API. */
export interface PlanItem {
  task: TodayTask;
  startUtc: string;
  endUtc: string;
  minutes: number;
  /** La tarea no está estimada y se le ha supuesto una hora. */
  durationAssumed: boolean;
}

/** Una candidata que no cabe en ningún hueco. */
export interface PlanUnplaced {
  task: TodayTask;
  minutes: number;
  durationAssumed: boolean;
}

/** GET /api/plan. */
export interface DayPlan {
  /** «yyyy-MM-dd». */
  date: string;
  items: PlanItem[];
  unplaced: TodaySection<PlanUnplaced>;
  /** Cuántas quedan fuera por tener ya tiempo reservado ese día. */
  alreadyReserved: number;
  events: TodayEvent[];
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

export interface PlanRequest {
  date: string;
  hours: PlanHours;
  areaId: string | null;
}
