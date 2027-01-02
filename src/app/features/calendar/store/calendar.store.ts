import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CalendarService } from '../services/calendar.service';
import { ALL_AREAS, CalendarAreaFilter, CalendarDto, CalendarEventDto } from '../services/calendar.models';
import { AreasStore } from '../../areas/store/areas.store';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { TaskService } from '../../../core/services/api/task.service';
import { HabitService } from '../../../core/services/api/habit.service';
import { HabitOccurrence, TaskSummary, dateToIso } from '../../../core/models';

/** La sincronización se encola en el servidor: se recarga unas veces hasta ver el resultado. */
const SYNC_POLL_MS = 3000;
const SYNC_POLL_ATTEMPTS = 6;

/** Antes guardaba «personal»/«work»; un valor que no es un ámbito vivo se trata como «Todos». */
const AREA_KEY = 'calendar_area';
const HIDDEN_KEY = 'calendar_hidden';
const SHOW_TASKS_KEY = 'calendar_show_tasks';
const SHOW_UNTIMED_HABITS_KEY = 'calendar_show_untimed_habits';
const MAX_TASK_DAYS = 62;

function readLocalArea(): CalendarAreaFilter {
  try {
    return localStorage.getItem(AREA_KEY) || ALL_AREAS;
  } catch {
    return ALL_AREAS;
  }
}

function readHiddenCalendars(): Set<string> {
  try {
    const v = localStorage.getItem(HIDDEN_KEY);
    if (v) return new Set<string>(JSON.parse(v) as string[]);
  } catch {
    // ignore
  }
  return new Set<string>();
}

function readShowTasks(): boolean {
  try {
    return localStorage.getItem(SHOW_TASKS_KEY) !== 'false';
  } catch {
    return true;
  }
}

function saveShowTasks(show: boolean): void {
  try { localStorage.setItem(SHOW_TASKS_KEY, String(show)); } catch { /* ignore */ }
}

function readShowUntimedHabits(): boolean {
  try {
    return localStorage.getItem(SHOW_UNTIMED_HABITS_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * El intervalo de días [from, to] que se pide de tareas y hábitos para un rango visible de FullCalendar, cuyo
 * final es exclusivo. Se recorta a 62 días, el máximo que acepta el servidor (design.md D9).
 */
export function taskDayRange(from: Date, to: Date): { from: string; to: string } {
  const last = new Date(to);
  last.setDate(last.getDate() - 1);
  const max = new Date(from);
  max.setDate(max.getDate() + MAX_TASK_DAYS - 1);
  return { from: dateToIso(from), to: dateToIso(last < max ? last : max) };
}

function saveLocalArea(area: CalendarAreaFilter): void {
  try { localStorage.setItem(AREA_KEY, area); } catch { /* ignore */ }
}

function saveHiddenCalendars(hidden: Set<string>): void {
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden])); } catch { /* ignore */ }
}

export interface VisibleRange {
  from: Date;
  to: Date;
}

@Injectable({ providedIn: 'root' })
export class CalendarStore {
  private readonly service = inject(CalendarService);
  private readonly taskService = inject(TaskService);
  private readonly habitService = inject(HabitService);
  private readonly areas = inject(AreasStore);

  private readonly _calendars = signal<CalendarDto[]>([]);
  private readonly _events = signal<CalendarEventDto[]>([]);
  private readonly _range = signal<VisibleRange | null>(null);
  private readonly _syncing = signal(false);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _syncError = signal<string | null>(null);
  private readonly _area = signal<CalendarAreaFilter>(readLocalArea());
  private readonly _hiddenCalendars = signal<Set<string>>(readHiddenCalendars());
  /** Tareas con fecha límite del rango visible (specs/tareas «Tareas con fecha límite en la vista Calendario»). */
  private readonly _tasks = signal<TaskSummary[]>([]);
  private readonly _showTasks = signal(readShowTasks());
  /** Los días de los hábitos activos en el rango visible (specs/calendar-integration «Hábitos en la vista Calendario»). */
  private readonly _habits = signal<HabitOccurrence[]>([]);
  private readonly _showUntimedHabits = signal(readShowUntimedHabits());

  readonly calendars = this._calendars.asReadonly();
  readonly events = this._events.asReadonly();
  readonly range = this._range.asReadonly();
  readonly syncing = this._syncing.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly syncError = this._syncError.asReadonly();
  /**
   * El ámbito elegido en la vista, recordado en este dispositivo (specs/calendar-integration
   * «Selector de ámbito»). Si el recordado ya no existe o está archivado, es «Todos».
   */
  readonly area = computed<CalendarAreaFilter>(() => {
    const chosen = this._area();
    // Hasta tener el árbol no se sabe si sigue vivo: se respeta lo recordado.
    if (chosen === ALL_AREAS || !this.areas.loaded()) return chosen;
    return this.areas.roots().some((root) => root.id === chosen) ? chosen : ALL_AREAS;
  });
  readonly hiddenCalendars = this._hiddenCalendars.asReadonly();
  readonly tasks = this._tasks.asReadonly();
  readonly showTasks = this._showTasks.asReadonly();
  readonly habits = this._habits.asReadonly();
  readonly showUntimedHabits = this._showUntimedHabits.asReadonly();

  /** No son de ningún ámbito: con uno elegido no se ven. Los que no tienen hora, solo si se piden. */
  readonly visibleHabits = computed(() => {
    if (this.area() !== ALL_AREAS) return [];
    const untimed = this._showUntimedHabits();
    return this._habits().filter((habit) => untimed || habit.startTime);
  });

  /** Las tareas pasan por «Mostrar tareas» y por el ámbito: el de su elemento raíz. */
  readonly visibleTasks = computed(() => {
    if (!this._showTasks()) return [];
    const area = this.area();
    return area === ALL_AREAS
      ? this._tasks()
      : this._tasks().filter((task) => this.areas.rootIdOf(task.areaId) === area);
  });

  private readonly _syncWait = signal(0);
  private waitTimer: ReturnType<typeof setInterval> | null = null;
  /** Segundos que faltan para poder volver a pedir una sincronización (429 del servidor). */
  readonly syncWait = this._syncWait.asReadonly();

  readonly hasCalendar = computed(() => this._calendars().length > 0);

  readonly visibleEvents = computed(() => {
    const hidden = this._hiddenCalendars();
    const area = this.area();
    // «Todos» incluye los calendarios sin ámbito; un ámbito, solo los ligados a él.
    return this._events().filter(
      (e) => !hidden.has(e.calendarId) && (area === ALL_AREAS || e.areaId === area),
    );
  });

  async loadCalendars(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(this.service.listCalendars());
      if (res.isSuccess) this._calendars.set(res.value.calendars);
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudieron cargar tus calendarios.'));
    } finally {
      this._loading.set(false);
    }
  }

  async loadEvents(from: Date, to: Date): Promise<void> {
    this._range.set({ from, to });
    await Promise.all([this.loadCalendarEvents(from, to), this.loadTasks(from, to), this.loadHabits(from, to)]);
  }

  /** Vuelve a leer los eventos visibles, p. ej. tras mover un bloque de tiempo. */
  async refreshEvents(): Promise<void> {
    const range = this._range();
    if (range) await this.loadCalendarEvents(range.from, range.to);
  }

  private async loadCalendarEvents(from: Date, to: Date): Promise<void> {
    try {
      const res = await firstValueFrom(this.service.listEvents(from, to));
      if (res.isSuccess) this._events.set(res.value.events);
    } catch {
      // keep last events on error
    }
  }

  /** Se piden aunque estén ocultas: así reaparecen al momento al activar el interruptor. */
  private async loadTasks(from: Date, to: Date): Promise<void> {
    const range = taskDayRange(from, to);
    try {
      this._tasks.set(await firstValueFrom(this.taskService.byDueDate(range.from, range.to)));
    } catch {
      // Se conservan las últimas; los eventos se siguen viendo.
    }
  }

  private async loadHabits(from: Date, to: Date): Promise<void> {
    const range = taskDayRange(from, to);
    try {
      this._habits.set(await firstValueFrom(this.habitService.occurrences(range.from, range.to)));
    } catch {
      // Se conservan los últimos; los eventos y las tareas se siguen viendo.
    }
  }

  /** Marca o desmarca un hábito ese día. Lanza con un mensaje en español si falla, sin cambiar nada. */
  async markHabit({ habitId, day }: HabitOccurrence, done: boolean): Promise<void> {
    try {
      await firstValueFrom(this.habitService.setDay(habitId, day, done));
    } catch (err) {
      throw new Error(apiErrorMessage(err, 'No se pudo marcar el hábito.'));
    }
    this._habits.update((habits) => habits.map((h) => (h.habitId === habitId && h.day === day ? { ...h, done } : h)));
  }

  setShowUntimedHabits(show: boolean): void {
    this._showUntimedHabits.set(show);
    try { localStorage.setItem(SHOW_UNTIMED_HABITS_KEY, String(show)); } catch { /* ignore */ }
  }

  /** La fecha límite y el elemento de la tarea de un bloque, que puede no estar entre las del rango visible. */
  async taskOf(taskId: string): Promise<{ dueDate: string | null; areaId: string } | null> {
    try {
      const { dueDate, areaId } = await firstValueFrom(this.taskService.get(taskId));
      return { dueDate, areaId };
    } catch {
      return null;
    }
  }

  setShowTasks(show: boolean): void {
    this._showTasks.set(show);
    saveShowTasks(show);
  }

  /** `areaId` vacío deja el calendario sin ámbito. */
  async patchCalendar(id: string, patch: { areaId?: string; color?: string; enabled?: boolean }): Promise<void> {
    await firstValueFrom(this.service.patchCalendar(id, patch));
    const { areaId, ...rest } = patch;
    this._calendars.update((cals) =>
      cals.map((c) =>
        c.id === id
          ? {
              ...c,
              ...rest,
              color: patch.color ?? c.color,
              areaId: areaId === undefined ? c.areaId : areaId || null,
            }
          : c,
      ),
    );
    // Los eventos llevan el ámbito de su calendario: se releen para que el filtro lo vea.
    const range = this._range();
    if (areaId !== undefined && range) await this.loadCalendarEvents(range.from, range.to);
  }

  async requestSync(): Promise<void> {
    if (this._syncing() || this._syncWait() > 0) return;
    this._syncing.set(true);
    this._syncError.set(null);
    const before = this.latestSync();
    try {
      await firstValueFrom(this.service.requestSync());
      await this.refresh();
      void this.pollUntilSynced(before);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 429) {
        const retry = Number(err.headers?.get('Retry-After')) || 60;
        this.startWait(retry);
      } else {
        this._syncError.set(apiErrorMessage(err, 'No se pudo sincronizar.'));
      }
    } finally {
      this._syncing.set(false);
    }
  }

  async refresh(): Promise<void> {
    await this.loadCalendars();
    const range = this._range();
    if (range) await this.loadEvents(range.from, range.to);
  }

  private latestSync(): number {
    return Math.max(0, ...this._calendars().map((c) => (c.lastSyncedAt ? Date.parse(c.lastSyncedAt) : 0)));
  }

  private async pollUntilSynced(before: number): Promise<void> {
    for (let i = 0; i < SYNC_POLL_ATTEMPTS && this.latestSync() <= before; i++) {
      await new Promise((r) => setTimeout(r, SYNC_POLL_MS));
      await this.refresh();
    }
  }

  private startWait(seconds: number): void {
    if (this.waitTimer) clearInterval(this.waitTimer);
    this._syncWait.set(seconds);
    this.waitTimer = setInterval(() => {
      const next = this._syncWait() - 1;
      this._syncWait.set(Math.max(0, next));
      if (next <= 0 && this.waitTimer) {
        clearInterval(this.waitTimer);
        this.waitTimer = null;
      }
    }, 1000);
  }

  setArea(area: CalendarAreaFilter): void {
    this._area.set(area);
    saveLocalArea(area);
  }

  toggleCalendarVisibility(id: string): void {
    this._hiddenCalendars.update((hidden) => {
      const next = new Set(hidden);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveHiddenCalendars(next);
      return next;
    });
  }

  reset(): void {
    this._calendars.set([]);
    this._events.set([]);
    this._tasks.set([]);
    this._habits.set([]);
    this._range.set(null);
    this._error.set(null);
    this._syncError.set(null);
  }
}
