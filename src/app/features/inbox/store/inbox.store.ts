import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { InboxService } from '../../../core/services/api/inbox.service';
import { NoteService } from '../../../core/services/api/note.service';
import { TaskService } from '../../../core/services/api/task.service';
import { InboxCountStore } from '../../../core/stores/inbox-count.store';
import { InboxEntry } from '../../../core/models';
import { apiErrorMessage } from '../../../core/utils/http-errors';

/**
 * Las acciones sobre una entrada de la bandeja (specs/bandeja «Procesar una entrada»). Las usan la
 * página «Bandeja» y el primer paso de la revisión. Cada acción saca la entrada de la lista sin
 * recargarla y actualiza el contador de la navegación.
 */
@Injectable({ providedIn: 'root' })
export class InboxStore {
  private readonly service = inject(InboxService);
  private readonly notes = inject(NoteService);
  private readonly tasks = inject(TaskService);
  private readonly counter = inject(InboxCountStore);

  private readonly _items = signal<InboxEntry[]>([]);
  private readonly _total = signal(0);
  private readonly _loaded = signal(false);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  /** Ids de las entradas con una acción en curso, para desactivar sus botones. */
  private readonly _busy = signal<ReadonlySet<string>>(new Set());

  readonly items = this._items.asReadonly();
  readonly total = this._total.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly busy = this._busy.asReadonly();

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      this.show(await firstValueFrom(this.service.get()));
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudo cargar la bandeja.'));
    } finally {
      this._loading.set(false);
    }
  }

  /** Para la revisión, que ya trae la bandeja en su propia consulta. */
  show(view: { items: InboxEntry[]; total: number }): void {
    this._items.set(view.items);
    this._total.set(view.total);
    this._loaded.set(true);
    this.counter.set(view.total);
  }

  processed(entry: InboxEntry): Promise<boolean> {
    return this.act(entry, () => firstValueFrom(this.service.processed(entry.kind, entry.id)), 'No se pudo marcar como procesada.');
  }

  setArea(entry: InboxEntry, areaId: string | null): Promise<boolean> {
    return this.act(entry, () => firstValueFrom(this.service.setArea(entry.kind, entry.id, areaId)), 'No se pudo cambiar el elemento.');
  }

  toTask(entry: InboxEntry, areaId: string): Promise<boolean> {
    return this.act(entry, () => firstValueFrom(this.service.toTask(entry.id, areaId)), 'No se pudo convertir en tarea.');
  }

  remove(entry: InboxEntry): Promise<boolean> {
    const request = entry.kind === 'task' ? this.tasks.delete(entry.id) : this.notes.delete(entry.id);
    return this.act(entry, () => firstValueFrom(request), 'No se pudo borrar.');
  }

  reset(): void {
    this._items.set([]);
    this._total.set(0);
    this._loaded.set(false);
    this._error.set(null);
  }

  /** True si la acción salió bien: la entrada deja la lista y el contador baja. */
  private async act(entry: InboxEntry, action: () => Promise<unknown>, fallback: string): Promise<boolean> {
    this._busy.update((busy) => new Set(busy).add(entry.id));
    this._error.set(null);
    try {
      await action();
      this._items.update((items) => items.filter((item) => item.id !== entry.id));
      this._total.update((total) => Math.max(0, total - 1));
      this.counter.set(this._total());
      return true;
    } catch (err) {
      this._error.set(apiErrorMessage(err, fallback));
      return false;
    } finally {
      this._busy.update((busy) => {
        const next = new Set(busy);
        next.delete(entry.id);
        return next;
      });
    }
  }
}
