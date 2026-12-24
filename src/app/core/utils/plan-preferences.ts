import { PlanHours } from '../models';

/** Lo que se recuerda en este dispositivo para planificar: el horario es el mismo en «Planificar» y al buscar hueco. */
export const PLAN_HOURS_KEY = 'plan_hours';
export const PLAN_WEEKENDS_KEY = 'plan_weekends';
export const PLAN_ON_CREATE_KEY = 'plan_on_create';

export const DEFAULT_HOURS: PlanHours = { from: '09:00', to: '19:00', hasBreak: true, breakFrom: '14:00', breakTo: '15:00' };

const TIME = /^\d{2}:\d{2}$/;

export function readHours(): PlanHours {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAN_HOURS_KEY) ?? 'null') as Partial<PlanHours> | null;
    const hours = { ...DEFAULT_HOURS, ...saved };
    const times = [hours.from, hours.to, hours.breakFrom, hours.breakTo];
    return times.every((time) => TIME.test(time)) && hours.from < hours.to ? hours : DEFAULT_HOURS;
  } catch {
    return DEFAULT_HOURS;
  }
}

export function saveHours(hours: PlanHours): void {
  save(PLAN_HOURS_KEY, JSON.stringify(hours));
}

/** Por qué no vale un horario, o null. El servidor comprueba lo mismo. */
export function hoursError(hours: PlanHours): string | null {
  if (!hours.from || !hours.to) return 'Indica a qué hora empiezas y a qué hora acabas.';
  if (hours.to <= hours.from) return 'El horario tiene que acabar después de empezar.';
  if (!hours.hasBreak) return null;
  if (!hours.breakFrom || !hours.breakTo) return 'Indica cuándo empieza y acaba la pausa, o quítala.';
  if (hours.breakTo <= hours.breakFrom) return 'La pausa tiene que acabar después de empezar.';
  return hours.breakFrom < hours.from || hours.breakTo > hours.to ? 'La pausa tiene que quedar dentro del horario.' : null;
}

/** «Incluir fines de semana» al buscar hueco: apagado hasta que se elige. */
export function readWeekends(): boolean {
  return readFlag(PLAN_WEEKENDS_KEY, false);
}

export function saveWeekends(include: boolean): void {
  save(PLAN_WEEKENDS_KEY, `${include}`);
}

/** «Planificar al crear»: marcada hasta que se desmarca. */
export function readPlanOnCreate(): boolean {
  return readFlag(PLAN_ON_CREATE_KEY, true);
}

export function savePlanOnCreate(plan: boolean): void {
  save(PLAN_ON_CREATE_KEY, `${plan}`);
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    return saved === 'true' || saved === 'false' ? saved === 'true' : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento solo se pierde el recuerdo.
  }
}
