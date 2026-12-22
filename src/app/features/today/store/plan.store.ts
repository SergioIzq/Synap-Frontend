import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DayPlan, PlanHours, TodayTask, nextDayIso, todayIso } from '../../../core/models';
import { PlanService } from '../../../core/services/api/plan.service';
import { parseApiDate } from '../../../core/utils/dates';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { AreasStore } from '../../areas/store/areas.store';
import { TimeBlock } from '../../calendar/services/calendar.models';
import { CalendarService } from '../../calendar/services/calendar.service';
import { proposedCalendar, rememberCalendar, toInputs, toRange } from '../../calendar/services/time-blocks';
import { CalendarStore } from '../../calendar/store/calendar.store';
import { ALL_AREAS } from '../plan-link';
import { TodayStore } from './today.store';

export const PLAN_HOURS_KEY = 'plan_hours';
export const DEFAULT_HOURS: PlanHours = { from: '09:00', to: '19:00', hasBreak: true, breakFrom: '14:00', breakTo: '15:00' };

export type PlanDay = 'today' | 'tomorrow';

/** Lo que se puede cambiar de una tarea del plan sin tocar la tarea. */
export interface PlanAdjustment {
  time: string;
  minutes: number;
  calendarId: string | null;
}

/** Una tarea del plan tal como la ve y la ajusta el usuario. */
export interface PlanEntry extends PlanAdjustment {
  task: TodayTask;
  day: string;
  assumed: boolean;
  state: 'pending' | 'saving' | 'reserved';
  error: string | null;
  /** Lo elige la web: repetir una reserva con el mismo id no la duplica. */
  reservationId: string;
  /** Lo que se ha intentado reservar sin una respuesta correcta, por si el bloque sí se creó. */
  attempts: { calendarId: string; start: number; end: number }[];
}

const TIME = /^\d{2}:\d{2}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function readHours(): PlanHours {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAN_HOURS_KEY) ?? 'null') as Partial<PlanHours> | null;
    const hours = { ...DEFAULT_HOURS, ...saved };
    const times = [hours.from, hours.to, hours.breakFrom, hours.breakTo];
    return times.every((time) => TIME.test(time)) && hours.from < hours.to ? hours : DEFAULT_HOURS;
  } catch {
    return DEFAULT_HOURS;
  }
}

function saveHours(hours: PlanHours): void {
  try {
    localStorage.setItem(PLAN_HOURS_KEY, JSON.stringify(hours));
  } catch {
    // Sin almacenamiento solo se pierde el recuerdo del horario.
  }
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

/** Hoy, o mañana si el horario de hoy ya ha terminado. */
export function initialDay(hours: PlanHours, now: Date): PlanDay {
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}` >= hours.to ? 'tomorrow' : 'today';
}

/**
 * La página «Planificar» (specs/planificacion-del-dia). El plan lo calcula el servidor; los ajustes
 * viven aquí hasta aceptarlo y no recalculan nada. Se provee en la página: cada visita empieza de cero.
 */
@Injectable()
export class PlanStore {
  private readonly service = inject(PlanService);
  private readonly blocks = inject(CalendarService);
  private readonly calendarStore = inject(CalendarStore);
  private readonly areas = inject(AreasStore);

  private readonly _hours = signal(readHours());
  private readonly _day = signal<PlanDay>(initialDay(readHours(), new Date()));
  private readonly _area = signal<string | null>(inject(TodayStore).area());
  private readonly _plan = signal<DayPlan | null>(null);
  private readonly _entries = signal<PlanEntry[]>([]);
  private readonly _adjusted = signal(false);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);
  /** El ámbito al que se vuelve si el del enlace no es del usuario. */
  private areaBeforeLink: string | null = null;
  /** Solo vale la respuesta de la última petición. */
  private request = 0;

  readonly hours = this._hours.asReadonly();
  readonly day = this._day.asReadonly();
  readonly area = this._area.asReadonly();
  readonly plan = this._plan.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();
  /** Hay cambios del usuario que se perderían al recalcular. */
  readonly adjusted = this._adjusted.asReadonly();

  readonly entries = computed(() => [...this._entries()].sort((a, b) => startOf(a) - startOf(b)));
  /** Lo que reservaría «Aceptar». */
  readonly pending = computed(() => this.entries().filter((entry) => entry.state !== 'reserved'));
  readonly calendars = computed(() => this.calendarStore.calendars().filter((calendar) => calendar.enabled));
  readonly calendarsError = this.calendarStore.error;

  /** Con qué coincide cada tarea por reservar: eventos con hora y otras tareas del plan. */
  readonly overlaps = computed(() => {
    const busy = [
      ...(this._plan()?.events ?? [])
        .filter((event) => !event.allDay)
        .map((event) => ({ id: '', title: event.title || '(sin título)', start: parseApiDate(event.startUtc).getTime(), end: parseApiDate(event.endUtc).getTime() })),
      ...this._entries().map((entry) => ({ id: entry.task.id, title: entry.task.title, start: startOf(entry), end: endOf(entry) })),
    ];
    return new Map(
      this.pending().map((entry) => {
        const [start, end] = [startOf(entry), endOf(entry)];
        const titles = busy.filter((b) => b.id !== entry.task.id && b.start < end && b.end > start).map((b) => b.title);
        return [entry.task.id, [...new Set(titles)]] as const;
      }),
    );
  });

  /**
   * Lo que indica un enlace a la página, antes de la primera carga. Un día que no es hoy ni mañana o un
   * ámbito que no lo es se ignoran; si el ámbito no es del usuario, se sabrá al cargar.
   */
  openAt(day: string | null, area: string | null): void {
    const today = todayIso();
    if (day === today) this._day.set('today');
    else if (day === nextDayIso(today)) this._day.set('tomorrow');

    if (area === ALL_AREAS) {
      this._area.set(null);
    } else if (area && UUID.test(area)) {
      this.areaBeforeLink = this._area();
      this._area.set(area);
    }
  }

  async load(): Promise<void> {
    const invalid = hoursError(this._hours());
    const request = ++this.request;
    this._error.set(invalid);
    if (invalid) {
      // Un plan de otro horario no se puede aceptar.
      this.show(null);
      this._loading.set(false);
      return;
    }
    this._loading.set(true);
    const today = todayIso();
    const date = this._day() === 'today' ? today : nextDayIso(today);
    try {
      const [plan] = await Promise.all([
        firstValueFrom(this.service.get({ date, hours: this._hours(), areaId: this._area() })),
        this.calendarStore.loadCalendars(),
        this.areas.ensureLoaded(),
      ]);
      if (request === this.request) this.show(plan);
    } catch (err) {
      if (request !== this.request) return;
      // El ámbito del enlace puede no ser del usuario, y el recordado de «Hoy» haberse archivado o
      // borrado: se vuelve al anterior y, sin él, a «Todos».
      if (this._area() && (err as { status?: number } | null)?.status === 404) {
        this._area.set(this.areaBeforeLink);
        this.areaBeforeLink = null;
        await this.load();
        return;
      }
      this.show(null);
      this._error.set(apiErrorMessage(err, 'No se pudo calcular el plan.'));
    } finally {
      if (request === this.request) this._loading.set(false);
    }
  }

  async setDay(day: PlanDay): Promise<void> {
    if (this._saving()) return;
    this._day.set(day);
    await this.load();
  }

  async setArea(area: string | null): Promise<void> {
    if (this._saving()) return;
    this.areaBeforeLink = null;
    this._area.set(area);
    await this.load();
  }

  async setHours(change: Partial<PlanHours>): Promise<void> {
    if (this._saving()) return;
    this._hours.update((hours) => ({ ...hours, ...change }));
    if (!hoursError(this._hours())) saveHours(this._hours());
    await this.load();
  }

  /** Cambia una tarea del plan. No toca la tarea ni mueve las demás. */
  adjust(taskId: string, change: PlanAdjustment): void {
    const entry = this._entries().find((e) => e.task.id === taskId);
    if (!entry || this._saving() || entry.state !== 'pending' || !toRange(entry.day, change.time, change.minutes)) return;
    if (entry.time === change.time && entry.minutes === change.minutes && entry.calendarId === change.calendarId) return;
    this.patch(taskId, {
      ...change,
      assumed: entry.assumed && entry.minutes === change.minutes,
      error: null,
      // Con el id anterior el servidor devolvería el bloque con los datos viejos.
      reservationId: crypto.randomUUID(),
    });
    this._adjusted.set(true);
  }

  remove(taskId: string): void {
    if (this._saving()) return;
    this._entries.update((entries) => entries.filter((e) => e.task.id !== taskId || e.state === 'reserved'));
    this._adjusted.set(true);
  }

  /**
   * Reserva lo pendiente, una tarea tras otra porque cada escritura toma el candado del calendario
   * (design.md D5). Devuelve cuántas han fallado, o null si no había nada que reservar.
   */
  async accept(): Promise<number | null> {
    const pending = this.pending();
    if (this._saving() || this._loading() || pending.length === 0 || this.calendars().length === 0) return null;
    this._saving.set(true);
    let failed = 0;
    try {
      for (const entry of pending) {
        this.patch(entry.task.id, { state: 'saving', error: null });
        try {
          const block = await this.reserve(entry);
          const { day, time } = toInputs(block.start);
          const minutes = Math.round((Date.parse(block.end) - Date.parse(block.start)) / 60_000);
          this.patch(entry.task.id, { state: 'reserved', day, time, minutes, calendarId: block.calendarId });
        } catch (err) {
          failed++;
          this.patch(entry.task.id, {
            state: 'pending',
            error: apiErrorMessage(err, 'No se pudo contactar con el servidor. Inténtalo de nuevo.'),
          });
        }
      }
    } finally {
      this._saving.set(false);
    }
    // Lo ajustado ya está en el calendario; lo que falla se puede volver a ajustar.
    if (failed === 0) this._adjusted.set(false);
    return failed;
  }

  private async reserve(entry: PlanEntry): Promise<TimeBlock> {
    // Tras un fallo el bloque puede existir igualmente: se mira antes de volver a crearlo.
    if (entry.attempts.length > 0) {
      const existing = (await firstValueFrom(this.blocks.listBlocks(entry.task.id))).find((block) =>
        entry.attempts.some((a) => a.calendarId === block.calendarId && a.start === Date.parse(block.start) && a.end === Date.parse(block.end)),
      );
      if (existing) return existing;
    }
    const calendarId = entry.calendarId!;
    const [start, end] = [startOf(entry), endOf(entry)];
    this.patch(entry.task.id, { attempts: [...entry.attempts, { calendarId, start, end }] });
    const block = await firstValueFrom(
      this.blocks.reserveBlock(entry.task.id, {
        id: entry.reservationId,
        calendarId,
        startUtc: new Date(start).toISOString(),
        endUtc: new Date(end).toISOString(),
      }),
    );
    rememberCalendar(calendarId);
    return block;
  }

  private show(plan: DayPlan | null): void {
    this._plan.set(plan);
    this._adjusted.set(false);
    this._entries.set(
      (plan?.items ?? []).map((item) => ({
        task: item.task,
        ...toInputs(item.startUtc),
        minutes: item.minutes,
        assumed: item.durationAssumed,
        calendarId: proposedCalendar(this.calendars(), item.task.rootAreaId),
        state: 'pending',
        error: null,
        reservationId: crypto.randomUUID(),
        attempts: [],
      })),
    );
  }

  private patch(taskId: string, change: Partial<PlanEntry>): void {
    this._entries.update((entries) => entries.map((e) => (e.task.id === taskId ? { ...e, ...change } : e)));
  }
}

export function startOf(entry: Pick<PlanEntry, 'day' | 'time'>): number {
  return new Date(`${entry.day}T${entry.time}`).getTime();
}

export function endOf(entry: Pick<PlanEntry, 'day' | 'time' | 'minutes'>): number {
  return startOf(entry) + entry.minutes * 60_000;
}
