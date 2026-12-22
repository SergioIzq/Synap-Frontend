import { AreaCrumb } from './area.model';

/** Tareas de un elemento (specs/tareas). Estado y prioridad viajan con su nombre. */
export type TaskStatus = 'todo' | 'inProgress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export const TASK_STATUSES: readonly TaskStatus[] = ['todo', 'inProgress', 'done'];
export const TASK_PRIORITIES: readonly TaskPriority[] = ['high', 'medium', 'low'];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Por hacer',
  inProgress: 'En curso',
  done: 'Hecha',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
};

export const MAX_TASK_TITLE = 200;
export const MAX_TASK_DESCRIPTION = 10_000;
export const MAX_CHECKLIST_ITEMS = 100;
export const MAX_CHECKLIST_TEXT = 200;

/** Una tarea en una lista: la de un elemento o la del calendario. */
export interface TaskSummary {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  /** Día del calendario «yyyy-MM-dd», sin hora ni zona. */
  dueDate: string | null;
  areaId: string;
  areaName: string;
  /** Color efectivo del elemento (el propio o el heredado). */
  areaColor: string | null;
  checklistDone: number;
  checklistTotal: number;
  createdAt: string;
  /** Cómo se repite (tareas-recurrentes); null si no se repite. */
  recurrence?: string | null;
  /** Duración estimada en minutos; null o ausente si no se ha estimado. */
  estimatedMinutes?: number | null;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  position: number;
}

/** GET /api/tasks/{id}. */
export interface TaskDetail {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  /** «daily», «weekly:<0-6>» (0 = lunes) o «monthly:<1-28>»; null si no se repite. */
  recurrence: string | null;
  estimatedMinutes?: number | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  areaId: string;
  areaPath: AreaCrumb[];
  checklist: ChecklistItem[];
}

/** Lo que devuelve cualquier operación de checklist: la lista entera y su progreso. */
export interface ChecklistView {
  items: ChecklistItem[];
  done: number;
  total: number;
}

export interface TaskInput {
  title: string;
  description?: string | null;
  status?: TaskStatus | null;
  priority?: TaskPriority | null;
  dueDate?: string | null;
  /** Checklist inicial al crear (crear-tarea-con-checklist D2): textos ya recortados y sin vacíos. */
  checklist?: string[];
  /**
   * La repetición (tareas-recurrentes); exige fecha límite. Al editar se envía siempre: el PUT
   * reemplaza todos los campos y una ausente deja la tarea sin repetición.
   */
  recurrence?: string | null;
  /** Minutos, múltiplo de 15. Al editar se envía siempre, por lo mismo que la repetición. */
  estimatedMinutes?: number | null;
}

/** Las duraciones que ofrece la web; la API admite cualquier múltiplo de 15 hasta 12 horas. */
export const ESTIMATE_OPTIONS: readonly number[] = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];

/** «1 h 30 min». */
export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ');
}

/** La tarea creada al completar una que se repite (tareas-recurrentes D4). */
export interface TaskOccurrence {
  id: string;
  dueDate: string;
}

/**
 * Respuesta de cambiar el estado o editar: cuántos recordatorios se cancelaron al completarla y,
 * si se repetía, la siguiente ocurrencia.
 */
export interface TaskStatusChange {
  status: TaskStatus;
  cancelledReminders: number;
  nextOccurrence?: TaskOccurrence | null;
}

/** Hoy en el reloj del navegador, «yyyy-MM-dd»: «vencida» se decide con la fecha local (ambitos-y-tareas design.md). */
export function todayIso(now: Date = new Date()): string {
  return dateToIso(now);
}

/** Una fecha local como «yyyy-MM-dd». */
export function dateToIso(date: Date): string {
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isOverdue(task: { status: TaskStatus; dueDate: string | null }, today: string = todayIso()): boolean {
  return task.status !== 'done' && !!task.dueDate && task.dueDate < today;
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

/** Por fecha límite (sin fecha al final) y luego por prioridad, de alta a baja; el título desempata. */
export function compareTasks(a: TaskSummary, b: TaskSummary): number {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  return byPriority !== 0 ? byPriority : a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
}

/** Las tareas agrupadas por estado, cada grupo ya ordenado. */
export function groupTasksByStatus(tasks: readonly TaskSummary[]): Record<TaskStatus, TaskSummary[]> {
  const groups: Record<TaskStatus, TaskSummary[]> = { todo: [], inProgress: [], done: [] };
  for (const task of tasks) {
    groups[task.status].push(task);
  }
  for (const status of TASK_STATUSES) {
    groups[status].sort(compareTasks);
  }
  return groups;
}

/** «15 dic.», o con año si no es el actual. */
export function formatDueDate(dueDate: string, today: string = todayIso()): string {
  const date = new Date(`${dueDate}T00:00:00`);
  const sameYear = dueDate.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString('es-ES', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Un resultado de GET /api/tasks/search (busqueda-global): la tarea con su elemento y su ámbito. */
export interface TaskSearchResult {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  areaId: string;
  areaName: string;
  areaColor: string | null;
  rootAreaId: string;
  rootAreaName: string;
  recurrence: string | null;
}

/** Qué tipo de repetición tiene una tarea, para el selector (tareas-recurrentes D5). */
export type RecurrenceKind = 'none' | 'daily' | 'weekly' | 'monthly';

export function recurrenceKind(recurrence: string | null | undefined): RecurrenceKind {
  if (!recurrence) return 'none';
  if (recurrence === 'daily') return 'daily';
  return recurrence.startsWith('weekly:') ? 'weekly' : 'monthly';
}

/** El día de la semana de una fecha «yyyy-MM-dd», con 0 = lunes como en la API. */
export function weekdayOf(dueDate: string): number {
  return (new Date(`${dueDate}T00:00:00`).getDay() + 6) % 7;
}

/**
 * La repetición de un tipo que cae en el día de la fecha límite: el mismo día de la semana, o el
 * mismo día del mes hasta el 28, que es el último que existe en todos los meses.
 */
export function recurrenceFor(kind: RecurrenceKind, dueDate: string): string | null {
  switch (kind) {
    case 'daily':
      return 'daily';
    case 'weekly':
      return `weekly:${weekdayOf(dueDate)}`;
    case 'monthly':
      return `monthly:${Math.min(Number(dueDate.slice(8, 10)), 28)}`;
    default:
      return null;
  }
}
