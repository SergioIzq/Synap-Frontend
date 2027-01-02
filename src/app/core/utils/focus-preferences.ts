/** Lo que se recuerda en este dispositivo del ciclo de pomodoros (sesiones-pomodoro design.md D7). */
export const FOCUS_CYCLE_KEY = 'focus_cycle';
export const FOCUS_AREA_KEY = 'focus_area';
export const FOCUS_SERIES_KEY = 'focus_series';
export const FOCUS_BREAK_KEY = 'focus_break';

export interface FocusCycle {
  /** Minutos de un pomodoro. */
  focus: number;
  shortBreak: number;
  longBreak: number;
  /** Cada cuántos pomodoros completos llega el descanso largo. */
  every: number;
}

export const DEFAULT_CYCLE: FocusCycle = { focus: 25, shortBreak: 5, longBreak: 15, every: 4 };

export const CYCLE_LIMITS: Record<keyof FocusCycle, { min: number; max: number }> = {
  focus: { min: 10, max: 120 },
  shortBreak: { min: 1, max: 30 },
  longBreak: { min: 5, max: 60 },
  every: { min: 2, max: 8 },
};

/** Por qué no vale un valor del ciclo, o null. */
export function cycleError(field: keyof FocusCycle, value: number): string | null {
  const { min, max } = CYCLE_LIMITS[field];
  const unit = field === 'every' ? 'pomodoros' : 'minutos';
  if (!Number.isInteger(value)) return `Escribe un número entero, de ${min} a ${max} ${unit}.`;
  if (value < min) return `El mínimo son ${min} ${unit}.`;
  return value > max ? `El máximo son ${max} ${unit}.` : null;
}

export function readCycle(): FocusCycle {
  const saved = read<Partial<FocusCycle>>(FOCUS_CYCLE_KEY);
  const cycle = { ...DEFAULT_CYCLE };
  for (const field of Object.keys(cycle) as (keyof FocusCycle)[]) {
    const value = saved?.[field];
    if (typeof value === 'number' && !cycleError(field, value)) cycle[field] = value;
  }
  return cycle;
}

export function saveCycle(cycle: FocusCycle): void {
  save(FOCUS_CYCLE_KEY, cycle);
}

export function readFocusArea(): string | null {
  const area = read<unknown>(FOCUS_AREA_KEY);
  return typeof area === 'string' ? area : null;
}

export function saveFocusArea(areaId: string): void {
  save(FOCUS_AREA_KEY, areaId);
}

/** Los pomodoros completos seguidos. */
interface FocusSeries {
  count: number;
  /** Cuándo acabó el último, en milisegundos. */
  endedAt: number;
  lastId: string;
}

const SERIES_GAP_MS = 2 * 60 * 60_000;

/**
 * Suma un pomodoro completo a la serie y devuelve cuántos van. Empieza de nuevo tras dos horas sin
 * pomodoros. Con dos pestañas abiertas, el mismo solo cuenta una vez.
 */
export function addToSeries(id: string, startedAt: number, endedAt: number): number {
  const series = read<FocusSeries>(FOCUS_SERIES_KEY);
  if (series?.lastId === id) return series.count;
  const follows = !!series && typeof series.count === 'number' && startedAt - series.endedAt <= SERIES_GAP_MS;
  const count = follows ? series.count + 1 : 1;
  save(FOCUS_SERIES_KEY, { count, endedAt, lastId: id } satisfies FocusSeries);
  return count;
}

export function resetSeries(): void {
  remove(FOCUS_SERIES_KEY);
}

/** El descanso en curso: solo existe en este dispositivo. */
export interface FocusBreak {
  endsAt: number;
  minutes: number;
  long: boolean;
  /** En qué se trabajaba, para seguir con lo mismo. */
  areaId: string;
  taskId: string | null;
  focusMinutes: number;
}

export function readBreak(): FocusBreak | null {
  const saved = read<FocusBreak>(FOCUS_BREAK_KEY);
  return saved && typeof saved.endsAt === 'number' && typeof saved.areaId === 'string' ? saved : null;
}

export function saveBreak(value: FocusBreak | null): void {
  if (value) save(FOCUS_BREAK_KEY, value);
  else remove(FOCUS_BREAK_KEY);
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin almacenamiento solo se pierde el recuerdo.
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Igual: no había nada que recordar.
  }
}
