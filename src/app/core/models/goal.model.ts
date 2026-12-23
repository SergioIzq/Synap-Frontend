import { TaskStatus } from './task.model';

/** Objetivos de un elemento (specs/objetivos): por tareas vinculadas o por un valor numérico. */
export type GoalMeasure = 'tasks' | 'value';

export const MAX_GOAL_TITLE = 200;
export const MAX_GOAL_DESCRIPTION = 2_000;
export const MAX_GOAL_UNIT = 20;
export const MAX_GOAL_TASKS = 200;

export interface GoalTask {
  id: string;
  title: string;
  status: TaskStatus;
  areaId: string;
  areaName: string;
}

export interface Goal {
  id: string;
  title: string;
  description: string | null;
  /** Día del calendario «yyyy-MM-dd», sin hora ni zona. */
  targetDate: string | null;
  measure: GoalMeasure;
  /** Los tres valores son null en un objetivo por tareas. */
  startValue: number | null;
  currentValue: number | null;
  targetValue: number | null;
  unit: string | null;
  /** Porcentaje entero de 0 a 100, calculado por la API. */
  progress: number;
  tasksDone: number;
  tasksTotal: number;
  tasks: GoalTask[];
  achievedAt: string | null;
  /** El ahorro de Kash del que vienen el valor y la meta; null si no está vinculado. */
  kashGoalId: string | null;
  kashSyncedAt: string | null;
}

/** Un objetivo de ahorro de Kash que se puede vincular. */
export interface KashGoalOption {
  id: string;
  name: string;
  saved: number;
  target: number;
  /** Día «yyyy-MM-dd». */
  deadline: string | null;
}

export type KashGoalsStatus = 'ok' | 'not_connected' | 'needs_reconnect' | 'unavailable';

export interface KashGoalOptions {
  status: KashGoalsStatus;
  goals: KashGoalOption[];
}

/** `missing`: los objetivos cuyo ahorro ya no existe en Kash. */
export interface KashGoalsSync {
  status: KashGoalsStatus;
  missing: string[];
}

export interface GoalInput {
  title: string;
  description?: string | null;
  targetDate?: string | null;
  startValue?: number | null;
  targetValue?: number | null;
  unit?: string | null;
  /** El conjunto entero de tareas vinculadas; sin él, no cambian. */
  taskIds?: string[];
  /** Vincula a ese ahorro de Kash, que pone el valor, la meta y la unidad; sin él, el vínculo no cambia. */
  kashGoalId?: string;
}

/** «15.000 €»: con los decimales que tenga, hasta 2. */
export function formatGoalValue(value: number | null, unit: string | null): string {
  const number = (value ?? 0).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  return unit ? `${number} ${unit}` : number;
}
