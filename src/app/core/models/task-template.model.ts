import { TaskPriority } from './task.model';

/** Plantillas de tareas (specs/plantillas-tareas). */
export const MAX_TEMPLATE_NAME = 100;
export const MAX_TEMPLATE_TASKS = 50;
export const MAX_TEMPLATE_OFFSET = 365;

export interface TaskTemplateItem {
  title: string;
  description: string | null;
  priority: TaskPriority;
  checklist: string[];
  /** Días respecto a la fecha con la que se usa: negativo es antes, 0 el mismo día y null sin fecha límite. */
  offsetDays: number | null;
}

export interface TaskTemplateInput {
  name: string;
  tasks: TaskTemplateItem[];
}

export interface TaskTemplate extends TaskTemplateInput {
  id: string;
}

/** La fecha límite que tendrá la tarea. En UTC, para que un cambio de hora no la desplace. */
export function templateDueDate(date: string, offsetDays: number | null): string | null {
  if (offsetDays === null) return null;
  const due = new Date(`${date}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + offsetDays);
  return due.toISOString().slice(0, 10);
}

/** «Sin fecha», «El mismo día», «1 día antes», «30 días después». */
export function offsetLabel(offsetDays: number | null): string {
  if (offsetDays === null) return 'Sin fecha';
  if (offsetDays === 0) return 'El mismo día';
  const days = Math.abs(offsetDays);
  return `${days} ${days === 1 ? 'día' : 'días'} ${offsetDays < 0 ? 'antes' : 'después'}`;
}

/** «1 tarea», «3 tareas». */
export function taskCount(count: number): string {
  return count === 1 ? '1 tarea' : `${count} tareas`;
}
