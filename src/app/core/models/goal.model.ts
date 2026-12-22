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
}

/** «15.000 €»: con los decimales que tenga, hasta 2. */
export function formatGoalValue(value: number | null, unit: string | null): string {
  const number = (value ?? 0).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  return unit ? `${number} ${unit}` : number;
}
