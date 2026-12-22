import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TaskTemplate, TaskTemplateInput } from '../../../core/models';
import { TaskTemplateService } from '../../../core/services/api/task-template.service';
import { apiErrorMessage } from '../../../core/utils/http-errors';

/** Las plantillas del usuario (plantillas-de-tareas design.md D5). Lo provee quien lo usa. */
@Injectable()
export class TaskTemplatesStore {
  private readonly service = inject(TaskTemplateService);

  private readonly _templates = signal<TaskTemplate[]>([]);
  private readonly _loaded = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly templates = this._templates.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly error = this._error.asReadonly();

  async load(): Promise<void> {
    this._error.set(null);
    try {
      this._templates.set(await firstValueFrom(this.service.list()));
      this._loaded.set(true);
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudieron cargar las plantillas.'));
    }
  }

  /** Crea la plantilla, o la sustituye si lleva `id`. Lanza con un mensaje en español si falla. */
  async save(id: string | null, input: TaskTemplateInput): Promise<void> {
    try {
      await firstValueFrom(id ? this.service.update(id, input) : this.service.create(input));
    } catch (err) {
      throw new Error(apiErrorMessage(err, 'No se pudo guardar la plantilla.'));
    }
    await this.load();
  }

  async remove(id: string): Promise<boolean> {
    this._error.set(null);
    try {
      await firstValueFrom(this.service.delete(id));
      this._templates.update((list) => list.filter((template) => template.id !== id));
      return true;
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudo borrar la plantilla.'));
      return false;
    }
  }
}
