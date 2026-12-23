import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { Goal, GoalInput, GoalMeasure } from '../../../core/models';
import { GoalService } from '../../../core/services/api/goal.service';
import { NotificationService } from '../../../core/services/notification.service';
import { apiErrorMessage, isHandledGlobally } from '../../../core/utils/http-errors';

/**
 * Los objetivos de la página de un elemento (specs/objetivos). Se provee en la propia página, como
 * las tareas. Tras cada cambio vuelve a leer la lista: el progreso y el orden los calcula la API
 * (objetivos-en-ambitos design.md D6).
 */
@Injectable()
export class AreaGoalsStore {
  private readonly service = inject(GoalService);
  private readonly notifications = inject(NotificationService);

  private readonly _areaId = signal<string | null>(null);
  private readonly _goals = signal<Goal[]>([]);
  private readonly _loaded = signal(false);
  private readonly _error = signal<string | null>(null);
  /** Id del objetivo con una petición en curso. */
  private readonly _busy = signal<string | null>(null);
  private readonly _missingInKash = signal<ReadonlySet<string>>(new Set());
  private loads = 0;

  readonly open = computed(() => this._goals().filter((g) => !g.achievedAt));
  readonly achieved = computed(() => this._goals().filter((g) => g.achievedAt));
  readonly loaded = this._loaded.asReadonly();
  readonly error = this._error.asReadonly();
  readonly busy = this._busy.asReadonly();
  /** Los objetivos cuyo ahorro ya no existe en Kash, según la última actualización que salió bien. */
  readonly missingInKash = this._missingInKash.asReadonly();

  /** Al abrir el elemento: enseña lo guardado y después trae de Kash los vinculados. */
  async load(areaId: string): Promise<void> {
    await this.read(areaId);
    if (this._areaId() === areaId && this.open().some((g) => g.kashGoalId)) await this.syncKash(areaId);
  }

  /** Sin avisos si falla: la tarjeta dice de cuándo son los datos (objetivos-con-ahorro-kash design.md D3). */
  private async syncKash(areaId: string): Promise<void> {
    try {
      const sync = await firstValueFrom(this.service.syncKash(areaId));
      if (sync.status !== 'ok' || this._areaId() !== areaId) return;
      this._missingInKash.set(new Set(sync.missing));
      await this.read(areaId);
    } catch {
      // Se queda el último progreso guardado.
    }
  }

  private async read(areaId: string): Promise<void> {
    if (this._areaId() !== areaId) {
      this._areaId.set(areaId);
      this._goals.set([]);
      this._missingInKash.set(new Set());
      this._loaded.set(false);
    }
    // Solo vale la última lectura: una anterior más lenta traería datos viejos o de otro elemento.
    const load = ++this.loads;
    try {
      const goals = await firstValueFrom(this.service.list(areaId));
      if (load !== this.loads) return;
      this._goals.set(goals);
      this._loaded.set(true);
      this._error.set(null);
    } catch (err) {
      if (load === this.loads) this._error.set(apiErrorMessage(err, 'No se pudieron cargar los objetivos.'));
    }
  }

  /** Cambió una tarea: solo importa si algún objetivo se mide por tareas. */
  async refreshForTasks(): Promise<void> {
    if (this._goals().some((g) => g.measure === 'tasks')) await this.reload();
  }

  /** Lanza con un mensaje en español si falla, para enseñarlo en el diálogo sin perder lo escrito. */
  async create(measure: GoalMeasure, input: GoalInput): Promise<void> {
    const areaId = this._areaId();
    if (areaId) await this.save(this.service.create(areaId, measure, input), 'No se pudo crear el objetivo.');
  }

  /** Lanza como {@link create}. */
  async update(id: string, input: GoalInput): Promise<void> {
    await this.save(this.service.update(id, input), 'No se pudo guardar el objetivo.');
  }

  /** Devuelve si se guardó, para que la tarjeta recupere el valor anterior si no. */
  setValue(id: string, value: number): Promise<boolean> {
    return this.run(id, this.service.setValue(id, value), 'No se pudo guardar el valor.');
  }

  setAchieved(id: string, achieved: boolean): Promise<boolean> {
    return this.run(id, this.service.setAchieved(id, achieved), 'No se pudo cambiar el objetivo.');
  }

  unlinkKash(id: string): Promise<boolean> {
    return this.run(id, this.service.unlinkKash(id), 'No se pudo desvincular el objetivo.');
  }

  delete(id: string): Promise<boolean> {
    return this.run(id, this.service.delete(id), 'No se pudo eliminar el objetivo.');
  }

  private async reload(): Promise<void> {
    const areaId = this._areaId();
    if (areaId) await this.read(areaId);
  }

  private async save(request: Observable<unknown>, fallback: string): Promise<void> {
    try {
      await firstValueFrom(request);
    } catch (err) {
      throw new Error(apiErrorMessage(err, fallback));
    }
    await this.reload();
  }

  private async run(id: string, request: Observable<void>, fallback: string): Promise<boolean> {
    this._busy.set(id);
    try {
      await firstValueFrom(request);
      await this.reload();
      return true;
    } catch (err) {
      if (!isHandledGlobally(err)) this.notifications.error(apiErrorMessage(err, fallback));
      return false;
    } finally {
      this._busy.set(null);
    }
  }
}
