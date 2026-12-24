import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AreaService } from '../../../core/services/api/area.service';
import { TaskService } from '../../../core/services/api/task.service';
import { TaskTemplateService } from '../../../core/services/api/task-template.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CompletionSoundService } from '../../../core/services/completion-sound.service';
import {
  ChecklistItem,
  TaskInput,
  TaskStatus,
  TaskStatusChange,
  TaskSummary,
  formatDueDate,
  groupTasksByStatus,
} from '../../../core/models';
import { apiErrorMessage, isHandledGlobally } from '../../../core/utils/http-errors';
import { AreasStore } from './areas.store';

export type TaskView = 'list' | 'board';

const VIEW_KEY = 'tasks_view';

function readView(): TaskView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'list';
  } catch {
    return 'list';
  }
}

/**
 * Avisa de cuántos recordatorios se cancelaron al completar una tarea (specs/reminders «Completar
 * una tarea cancela sus recordatorios pendientes») y, si se repetía, de cuándo vence la siguiente
 * (specs/tareas «Aviso al completar»). Compartido por la página de elemento, el detalle de tarea y
 * «Hoy».
 */
export function announceStatusChange(notifications: NotificationService, change: TaskStatusChange): void {
  if (change.status !== 'done') return;
  const n = change.cancelledReminders;
  const parts = [
    change.nextOccurrence ? `La siguiente vence el ${formatDueDate(change.nextOccurrence.dueDate)}.` : '',
    n === 0 ? '' : n === 1 ? 'Se canceló 1 recordatorio pendiente.' : `Se cancelaron ${n} recordatorios pendientes.`,
  ].filter((p) => p);
  if (parts.length > 0) notifications.success('Tarea hecha', parts.join(' '));
}

/**
 * La tarea nueva que creó el servidor al completar una que se repite, tal como la crea: la misma
 * por hacer, con la checklist sin marcar y la fecha siguiente. La completada pierde la repetición.
 */
export function nextOccurrenceOf(task: TaskSummary, change: TaskStatusChange): TaskSummary | null {
  const next = change.nextOccurrence;
  if (!next) return null;
  return { ...task, id: next.id, status: 'todo', dueDate: next.dueDate, checklistDone: 0, createdAt: new Date().toISOString() };
}

/**
 * Las tareas de la página de un elemento (specs/tareas «Tareas en la página de elemento en lista o
 * tablero»). Se provee en la propia página: cada elemento tiene las suyas. La vista elegida se
 * recuerda en este dispositivo para todos los elementos.
 */
@Injectable()
export class AreaTasksStore {
  private readonly areaService = inject(AreaService);
  private readonly taskService = inject(TaskService);
  private readonly templateService = inject(TaskTemplateService);
  private readonly areasStore = inject(AreasStore);
  private readonly notifications = inject(NotificationService);
  private readonly sound = inject(CompletionSoundService);

  private readonly _areaId = signal<string | null>(null);
  private readonly _tasks = signal<TaskSummary[]>([]);
  private readonly _includeDescendants = signal(false);
  private readonly _view = signal<TaskView>(readView());
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  /** Checklists ya desplegadas en la lista, por tarea: se piden la primera vez que se abren. */
  private readonly _checklists = signal<Record<string, ChecklistItem[]>>({});

  /**
   * Sube cuando el servidor ya guardó un cambio de estado o un borrado, no con el cambio optimista:
   * quien dependa de las tareas (los objetivos) puede volver a leer.
   */
  private readonly _savedChanges = signal(0);

  readonly savedChanges = this._savedChanges.asReadonly();
  readonly tasks = this._tasks.asReadonly();
  readonly includeDescendants = this._includeDescendants.asReadonly();
  readonly view = this._view.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();

  readonly groups = computed(() => groupTasksByStatus(this._tasks()));
  readonly checklists = this._checklists.asReadonly();

  async load(areaId: string): Promise<void> {
    if (this._areaId() !== areaId) {
      this._tasks.set([]);
      this._checklists.set({});
    }
    this._areaId.set(areaId);
    this._loading.set(true);
    try {
      this._tasks.set(await firstValueFrom(this.areaService.tasks(areaId, this._includeDescendants())));
    } catch {
      // La página ya distingue «no existe»; aquí solo se conserva lo último cargado.
    } finally {
      this._loading.set(false);
    }
  }

  setView(view: TaskView): void {
    this._view.set(view);
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Sin almacenamiento la vista vale solo para esta visita.
    }
  }

  async setIncludeDescendants(include: boolean): Promise<void> {
    this._includeDescendants.set(include);
    const areaId = this._areaId();
    if (areaId) await this.load(areaId);
  }

  /** Devuelve la tarea creada, o null si aún no hay elemento. Lanza si falla. */
  async create(input: TaskInput): Promise<{ id: string; areaId: string } | null> {
    const areaId = this._areaId();
    if (!areaId) return null;
    this._saving.set(true);
    try {
      const id = await firstValueFrom(this.taskService.create(areaId, input));
      this.notifications.success('Tarea creada');
      await Promise.all([this.load(areaId), this.areasStore.refreshCounters()]);
      return { id, areaId };
    } catch (err) {
      this.report(err, 'No se pudo crear la tarea.');
      throw err;
    } finally {
      this._saving.set(false);
    }
  }

  /**
   * Crea todas las tareas de una plantilla a partir de una fecha (specs/plantillas-tareas). Lanza con
   * un mensaje en español si falla, para enseñarlo en el diálogo.
   */
  async applyTemplate(templateId: string, date: string): Promise<void> {
    const areaId = this._areaId();
    if (!areaId) return;
    let created: number;
    try {
      created = await firstValueFrom(this.templateService.apply(templateId, areaId, date));
    } catch (err) {
      throw new Error(apiErrorMessage(err, 'No se pudieron crear las tareas.'));
    }
    this.notifications.success(created === 1 ? 'Se ha creado 1 tarea' : `Se han creado ${created} tareas`);
    await Promise.all([this.load(areaId), this.areasStore.refreshCounters()]);
  }

  /** Borra una tarea desde la lista (deslizar en el móvil) y recarga la lista y los contadores. */
  async delete(taskId: string): Promise<void> {
    const areaId = this._areaId();
    try {
      await firstValueFrom(this.taskService.delete(taskId));
      this._savedChanges.update((n) => n + 1);
      this.notifications.success('Tarea eliminada');
      await Promise.all([areaId ? this.load(areaId) : undefined, this.areasStore.refreshCounters()]);
    } catch (err) {
      this.report(err, 'No se pudo eliminar la tarea.');
    }
  }

  /**
   * Cambia el estado en el sitio (el tablero mueve la tarjeta al soltarla) y lo deshace si el
   * servidor lo rechaza.
   */
  async setStatus(taskId: string, status: TaskStatus): Promise<void> {
    const before = this._tasks();
    const task = before.find((t) => t.id === taskId);
    if (!task || task.status === status) return;

    this._tasks.set(before.map((t) => (t.id === taskId ? { ...t, status } : t)));
    try {
      const change = await firstValueFrom(this.taskService.setStatus(taskId, status));
      this._savedChanges.update((n) => n + 1);
      announceStatusChange(this.notifications, change);
      const next = nextOccurrenceOf(task, change);
      if (next) {
        // Sin recargar: la nueva aparece en la lista y la completada se queda sin repetición.
        this._tasks.update((tasks) => [...tasks.map((t) => (t.id === taskId ? { ...t, recurrence: null } : t)), next]);
      }
      void this.areasStore.refreshCounters();
    } catch (err) {
      this._tasks.set(before);
      this.report(err, 'No se pudo cambiar el estado.');
    }
  }

  /** Trae la checklist de una tarea para desplegarla en la lista; si ya se trajo, no repite. */
  async loadChecklist(taskId: string): Promise<void> {
    if (this._checklists()[taskId]) return;
    try {
      const task = await firstValueFrom(this.taskService.get(taskId));
      this._checklists.update((all) => ({ ...all, [taskId]: task.checklist }));
    } catch (err) {
      this.report(err, 'No se pudo cargar la checklist.');
    }
  }

  /**
   * Marca o desmarca un ítem en el sitio, con el progreso de la fila, y lo deshace si el servidor
   * lo rechaza. No toca el estado de la tarea (specs/tareas «Checklist de una tarea»).
   */
  async toggleItem(taskId: string, itemId: string, done: boolean): Promise<void> {
    const items = this._checklists()[taskId];
    if (!items?.some((i) => i.id === itemId && i.done !== done)) return;
    const beforeTasks = this._tasks();
    const beforeItems = items;

    const next = items.map((i) => (i.id === itemId ? { ...i, done } : i));
    this.setChecklist(taskId, next);
    if (done) this.sound.play(next.every((i) => i.done));
    try {
      const view = await firstValueFrom(this.taskService.updateItem(taskId, itemId, { done }));
      this.setChecklist(taskId, view.items);
    } catch (err) {
      this._tasks.set(beforeTasks);
      this._checklists.update((all) => ({ ...all, [taskId]: beforeItems }));
      this.report(err, 'No se pudo guardar la checklist.');
    }
  }

  private setChecklist(taskId: string, items: ChecklistItem[]): void {
    this._checklists.update((all) => ({ ...all, [taskId]: items }));
    const done = items.filter((i) => i.done).length;
    this._tasks.update((tasks) =>
      tasks.map((t) => (t.id === taskId ? { ...t, checklistDone: done, checklistTotal: items.length } : t)),
    );
  }

  private report(err: unknown, fallback: string): void {
    if (!isHandledGlobally(err)) {
      this.notifications.error(apiErrorMessage(err, fallback));
    }
  }
}
