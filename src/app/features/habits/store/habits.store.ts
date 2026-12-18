import { Injectable, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { HabitService } from '../../../core/services/api/habit.service';
import { Habit, HabitInput } from '../../../core/models';
import { apiErrorMessage } from '../../../core/utils/http-errors';

/**
 * Los hábitos del usuario (habitos design.md D5). Cada cambio sustituye el hábito con la respuesta
 * de la API, que ya trae sus estadísticas recalculadas: la página no vuelve a leer la lista.
 */
@Injectable({ providedIn: 'root' })
export class HabitsStore {
  private readonly service = inject(HabitService);

  private readonly _today = signal<string | null>(null);
  private readonly _habits = signal<Habit[]>([]);
  private readonly _archived = signal<Habit[]>([]);
  private readonly _loaded = signal(false);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  /** Claves «id» o «id:día» con una petición en curso. */
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly today = this._today.asReadonly();
  readonly habits = this._habits.asReadonly();
  readonly archived = this._archived.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly busy = this._busy.asReadonly();

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const view = await firstValueFrom(this.service.list());
      this._today.set(view.date);
      this._habits.set(view.items);
      this._loaded.set(true);
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudieron cargar los hábitos.'));
    } finally {
      this._loading.set(false);
    }
  }

  async loadArchived(): Promise<void> {
    try {
      this._archived.set((await firstValueFrom(this.service.list(true))).items);
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudieron cargar los hábitos archivados.'));
    }
  }

  /** Lanza con un mensaje en español si falla, para enseñarlo en el diálogo. */
  async create(input: HabitInput): Promise<void> {
    const habit = await this.call(this.service.create(input), 'No se pudo crear el hábito.');
    this._habits.update((list) => [...list, habit]);
  }

  async update(id: string, input: HabitInput): Promise<void> {
    this.replace(await this.call(this.service.update(id, input), 'No se pudo guardar el hábito.'));
  }

  async setDay(habit: Habit, day: string, done: boolean): Promise<void> {
    await this.run(`${habit.id}:${day}`, async () => this.replace(await firstValueFrom(this.service.setDay(habit.id, day, done))), 'No se pudo marcar el día.');
  }

  async archive(habit: Habit): Promise<void> {
    await this.run(habit.id, async () => {
      const archived = await firstValueFrom(this.service.archive(habit.id));
      this._habits.update((list) => list.filter((h) => h.id !== habit.id));
      this._archived.update((list) => [...list, archived]);
    }, 'No se pudo archivar el hábito.');
  }

  async restore(habit: Habit): Promise<void> {
    await this.run(habit.id, async () => {
      const restored = await firstValueFrom(this.service.restore(habit.id));
      this._archived.update((list) => list.filter((h) => h.id !== habit.id));
      // La lista va en orden de creación: el restaurado vuelve a su sitio al recargar; de momento, al final.
      this._habits.update((list) => [...list, restored]);
    }, 'No se pudo restaurar el hábito.');
  }

  async remove(habit: Habit): Promise<void> {
    await this.run(habit.id, async () => {
      await firstValueFrom(this.service.delete(habit.id));
      this._habits.update((list) => list.filter((h) => h.id !== habit.id));
      this._archived.update((list) => list.filter((h) => h.id !== habit.id));
    }, 'No se pudo borrar el hábito.');
  }

  reset(): void {
    this._today.set(null);
    this._habits.set([]);
    this._archived.set([]);
    this._loaded.set(false);
    this._error.set(null);
  }

  private replace(habit: Habit): void {
    this._habits.update((list) => list.map((h) => (h.id === habit.id ? habit : h)));
  }

  private async call<T>(request: Observable<T>, fallback: string): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (err) {
      throw new Error(apiErrorMessage(err, fallback));
    }
  }

  private async run(key: string, action: () => Promise<void>, fallback: string): Promise<void> {
    this._busy.update((busy) => new Set(busy).add(key));
    this._error.set(null);
    try {
      await action();
    } catch (err) {
      this._error.set(apiErrorMessage(err, fallback));
    } finally {
      this._busy.update((busy) => {
        const next = new Set(busy);
        next.delete(key);
        return next;
      });
    }
  }
}
