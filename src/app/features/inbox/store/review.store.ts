import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { InboxService } from '../../../core/services/api/inbox.service';
import { NoteService } from '../../../core/services/api/note.service';
import { TaskService } from '../../../core/services/api/task.service';
import { NotificationService } from '../../../core/services/notification.service';
import { NoteStatus, ReviewMoney, ReviewView, nextDayIso } from '../../../core/models';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { announceStatusChange } from '../../areas/store/area-tasks.store';
import { InboxStore } from './inbox.store';

/** Los pasos de la revisión, en su orden (specs/revision-semanal); «money», solo con Kash conectado. */
const REVIEW_STEPS = ['inbox', 'overdue', 'upcoming', 'notes'] as const;
export type ReviewListKey = (typeof REVIEW_STEPS)[number];
export type ReviewStepKey = ReviewListKey | 'money';

/**
 * La revisión semanal guiada (bandeja-y-revision-semanal D6): la vista entera en una consulta, el
 * paso actual y las acciones de cada paso. Tras una acción sobre una tarea o una nota se recarga la
 * vista, como en «Hoy»; las del paso de bandeja las hace {@link InboxStore} sin recargar.
 */
@Injectable({ providedIn: 'root' })
export class ReviewStore {
  private readonly service = inject(InboxService);
  private readonly tasks = inject(TaskService);
  private readonly notes = inject(NoteService);
  private readonly inbox = inject(InboxStore);
  private readonly notifications = inject(NotificationService);

  private readonly _view = signal<ReviewView | null>(null);
  private readonly _money = signal<ReviewMoney | null>(null);
  private readonly _moneyLoading = signal(false);
  private readonly _step = signal(0);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly view = this._view.asReadonly();
  readonly money = this._money.asReadonly();
  readonly moneyLoading = this._moneyLoading.asReadonly();
  /** «Dinero» se añade al saber que hay conexión: no hace esperar a los demás pasos. */
  readonly steps = computed<readonly ReviewStepKey[]>(() => {
    const money = this._money();
    return money && money.status !== 'not_connected' ? [...REVIEW_STEPS, 'money'] : REVIEW_STEPS;
  });
  readonly step = computed(() => Math.min(this._step(), this.steps().length - 1));
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly busy = this._busy.asReadonly();

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const view = await firstValueFrom(this.service.review());
      this._view.set(view);
      this.inbox.show(view.inbox);
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudo cargar la revisión.'));
    } finally {
      this._loading.set(false);
    }
  }

  /** Mientras se reintenta se conserva lo anterior, para que el paso no desaparezca. */
  async loadMoney(): Promise<void> {
    this._moneyLoading.set(true);
    try {
      this._money.set(await firstValueFrom(this.service.reviewMoney()));
    } catch (err) {
      // Una API anterior no tiene este paso: la revisión sigue como antes.
      const missing = err instanceof HttpErrorResponse && err.status === 404;
      this._money.set({ status: missing ? 'not_connected' : 'unavailable' });
    } finally {
      this._moneyLoading.set(false);
    }
  }

  next(): void {
    this._step.set(Math.min(this.steps().length - 1, this.step() + 1));
  }

  previous(): void {
    this._step.set(Math.max(0, this.step() - 1));
  }

  /** Igual que «Completar» en «Hoy»: el servidor cancela sus recordatorios pendientes. */
  async complete(taskId: string): Promise<void> {
    await this.act(
      taskId,
      async () => announceStatusChange(this.notifications, await firstValueFrom(this.tasks.setStatus(taskId, 'done'))),
      'No se pudo completar la tarea.',
    );
  }

  /** «Para mañana», igual que en «Hoy»: la edición normal con la fecha del día siguiente. */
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
            recurrence: task.recurrence,
            estimatedMinutes: task.estimatedMinutes,
          }),
        );
      },
      'No se pudo mover la tarea a mañana.',
    );
  }

  async setNoteStatus(noteId: string, status: NoteStatus | null): Promise<void> {
    await this.act(noteId, () => firstValueFrom(this.notes.setStatus(noteId, status)), 'No se pudo cambiar el estado.');
  }

  /** Registra la revisión (specs/revision-semanal «Completar la revisión»). True si se guardó. */
  async finish(): Promise<boolean> {
    this._error.set(null);
    try {
      const at = await firstValueFrom(this.service.completeReview());
      this._view.update((view) => (view ? { ...view, lastCompletedAt: at } : view));
      return true;
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudo registrar la revisión.'));
      return false;
    }
  }

  /** Al entrar se empieza por el primer paso con datos frescos. */
  reset(): void {
    this._view.set(null);
    this._money.set(null);
    this._step.set(0);
    this._error.set(null);
  }

  private async act(id: string, action: () => Promise<unknown>, fallback: string): Promise<void> {
    this._busy.update((busy) => new Set(busy).add(id));
    this._error.set(null);
    try {
      await action();
      await this.load();
    } catch (err) {
      this._error.set(apiErrorMessage(err, fallback));
    } finally {
      this._busy.update((busy) => {
        const next = new Set(busy);
        next.delete(id);
        return next;
      });
    }
  }
}
