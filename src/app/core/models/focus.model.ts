/** Pomodoros (specs/sesiones-pomodoro). */

/** El pomodoro en marcha o en pausa, tal como lo da la API. */
export interface FocusSession {
  id: string;
  status: 'running' | 'paused' | 'finished';
  startedAt: string;
  plannedMinutes: number;
  /** Lo que falta según el servidor: la web calcula el final con su propio reloj. */
  remainingSeconds: number;
  areaId: string;
  areaName: string;
  areaColor: string | null;
  taskId: string | null;
  taskTitle: string | null;
}

/** Lo que quedó al terminar: con menos de 5 minutos no se guarda nada. */
export interface FocusFinished {
  saved: boolean;
  workedSeconds: number;
  complete: boolean;
}

/** GET /api/focus-sessions/totals. */
export interface FocusTotals {
  totalSeconds: number;
  totalCompleted: number;
  weekSeconds: number;
  weekCompleted: number;
  /** Solo de un elemento; falta si no se conoce (sin calendario conectado o con una API anterior). */
  weekReservedSeconds?: number | null;
}

/** Con qué se abre el diálogo de empezar. Con tarea y sin elemento, el diálogo lo averigua. */
export interface FocusTarget {
  areaId?: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
}

/** «1 h 15 min» a partir de segundos, redondeado al minuto. */
export function focusLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}

export function pomodoros(count: number): string {
  return count === 1 ? '1 pomodoro' : `${count} pomodoros`;
}

/** «14:05». */
export function countdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, '0')}`;
}
