import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TodayService } from '../../../core/services/api/today.service';
import { TaskService } from '../../../core/services/api/task.service';
import { HabitService } from '../../../core/services/api/habit.service';
import { NotificationService } from '../../../core/services/notification.service';
import { announceStatusChange } from '../../areas/store/area-tasks.store';
import { TodayAreaFilter, TodayView, isTodayEmpty, nextDayIso } from '../../../core/models';
import { apiErrorMessage } from '../../../core/utils/http-errors';

/** El ámbito elegido en «Hoy», recordado en este dispositivo (specs/vista-hoy «Filtro recordado»). */
export const TODAY_AREA_KEY = 'today_area';

function readArea(): TodayAreaFilter {
  try {
    return localStorage.getItem(TODAY_AREA_KEY) || null;
  } catch {
    return null;
  }
}

function saveArea(area: TodayAreaFilter): void {
  try {
    if (area) localStorage.setItem(TODAY_AREA_KEY, area);
    else localStorage.removeItem(TODAY_AREA_KEY);
  } catch {
    // Sin almacenamiento solo se pierde el recuerdo del filtro.
  }
}

/**
 * La página «Hoy» (vista-hoy design.md D8). Cada carga pide la vista entera: una sola consulta, y
 * así lo que se ve tras una acción rápida siempre coincide con el servidor.
 */
@Injectable({ providedIn: 'root' })
export class TodayStore {
  private readonly service = inject(TodayService);
  private readonly tasks = inject(TaskService);
  private readonly habits = inject(HabitService);
  private readonly notifications = inject(NotificationService);

  private readonly _view = signal<TodayView | null>(null);
  private readonly _area = signal<TodayAreaFilter>(readArea());
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  /** Ids de las tareas con una acción rápida en curso, para desactivar sus botones. */
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly view = this._view.asReadonly();
  readonly area = this._area.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly busy = this._busy.asReadonly();

  readonly empty = computed(() => {
    const view = this._view();
    return !!view && isTodayEmpty(view);
  });

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      this._view.set(await firstValueFrom(this.service.get(this._area())));
    } catch (err) {
      // Un ámbito recordado que ya no existe responde 404: se vuelve a «Todos».
      if (this._area() && isNotFound(err)) {
        this.setAreaSilently(null);
        await this.load();
        return;
      }
      this._error.set(apiErrorMessage(err, 'No se pudo cargar lo de hoy.'));
    } finally {
      this._loading.set(false);
    }
  }

  async setArea(area: TodayAreaFilter): Promise<void> {
    this.setAreaSilently(area);
    await this.load();
  }

  /** Completar: el servidor cancela sus recordatorios pendientes (specs/vista-hoy «Completar desde Hoy»). */
  async complete(taskId: string): Promise<void> {
    await this.act(
      taskId,
      async () => announceStatusChange(this.notifications, await firstValueFrom(this.tasks.setStatus(taskId, 'done'))),
      'No se pudo completar la tarea.',
    );
  }

  /**
   * «Para mañana»: la edición normal de la tarea con la fecha límite del día siguiente al día local
   * de la vista (design.md D4). Se parte del detalle para no pisar la descripción.
   */
  async postpone(taskId: string): Promise<void> {
    const view = this._view();
    if (!view) return;
    await this.act(
      taskId,
      async () => {
        const task = await firstValueFrom(this.tasks.get(taskId));
        await firstValueFrom(
          this.tasks.update(taskId, {
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            dueDate: nextDayIso(view.date),
            // El PUT reemplaza todos los campos: sin esto perdería la repetición y la duración.
            recurrence: task.recurrence,
            estimatedMinutes: task.estimatedMinutes,
          }),
        );
      },
      'No se pudo mover la tarea a mañana.',
    );
  }

  /**
   * Marca o desmarca un hábito hoy (specs/vista-hoy «Marcar un hábito desde Hoy»). La respuesta
   * trae la racha recalculada, así que se sustituye en la vista sin volver a pedirla.
   */
  async toggleHabit(habitId: string, done: boolean): Promise<void> {
    const view = this._view();
    if (!view) return;
    this._busy.update((busy) => new Set(busy).add(habitId));
    this._error.set(null);
    try {
      const habit = await firstValueFrom(this.habits.setDay(habitId, view.date, done));
      this._view.update((current) => {
        if (!current?.habits) return current;
        const items = current.habits.items.map((h) =>
          h.id === habitId ? { ...h, doneToday: habit.doneToday, currentStreak: habit.currentStreak } : h,
        );
        return { ...current, habits: { ...current.habits, items } };
      });
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudo marcar el hábito.'));
    } finally {
      this._busy.update((busy) => {
        const next = new Set(busy);
        next.delete(habitId);
        return next;
      });
    }
  }

  reset(): void {
    this._view.set(null);
    this._error.set(null);
  }

  private async act(taskId: string, action: () => Promise<unknown>, fallback: string): Promise<void> {
    this._busy.update((busy) => new Set(busy).add(taskId));
    this._error.set(null);
    try {
      await action();
      await this.load();
    } catch (err) {
      this._error.set(apiErrorMessage(err, fallback));
    } finally {
      this._busy.update((busy) => {
        const next = new Set(busy);
        next.delete(taskId);
        return next;
      });
    }
  }

  private setAreaSilently(area: TodayAreaFilter): void {
    this._area.set(area);
    saveArea(area);
  }
}

function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'status' in err && (err as { status: number }).status === 404;
}
