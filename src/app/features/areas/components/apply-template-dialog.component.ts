import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { formatDueDate, offsetLabel, taskCount, templateDueDate, todayIso } from '../../../core/models';
import { AreaTasksStore } from '../store/area-tasks.store';
import { TaskTemplatesStore } from '../store/task-templates.store';

/**
 * «Desde plantilla» en las tareas de un elemento (specs/plantillas-tareas «Usar una plantilla desde
 * un elemento»): plantilla, fecha y vista previa de lo que se va a crear.
 */
@Component({
  selector: 'app-apply-template-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TaskTemplatesStore],
  imports: [ButtonModule, DialogModule, FormsModule, InputTextModule, RouterLink, SelectModule],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input { width: 100%; min-width: 0; }
    :host ::ng-deep .p-select { width: 100%; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; max-height: 16rem; overflow-y: auto; }
    li { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; font-size: var(--synap-text-sm); }
    .title { min-width: 0; overflow-wrap: anywhere; }
    .due { flex-shrink: 0; text-align: right; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .due.past { color: var(--synap-overdue); }
    .muted { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .error { margin: 0; font-size: var(--synap-text-xs); color: var(--synap-overdue); }
    .buttons { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.5rem; }
    .manage { margin-right: auto; font-size: var(--synap-text-xs); color: var(--p-primary-color); }
  `],
  template: `
    <p-dialog
      header="Crear tareas desde una plantilla"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [dismissableMask]="true"
      [style]="{ width: 'min(480px, calc(100vw - 2rem))' }"
      [draggable]="false"
    >
      <form ngNoForm novalidate (submit)="$event.preventDefault(); apply()">
        @if (templates.loaded() && templates.templates().length === 0) {
          <p class="muted">Aún no tienes plantillas. Guarda en una las tareas que repites y créalas aquí de una vez.</p>
        } @else {
          <div>
            <label for="apply-template">Plantilla</label>
            <p-select inputId="apply-template" [options]="templates.templates()" optionLabel="name" optionValue="id" placeholder="Elige una plantilla"
              [loading]="!templates.loaded() && !templates.error()" appendTo="body" [ngModel]="templateId()" [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="templateId.set($event)" />
          </div>
          <div>
            <label for="apply-date">A partir de la fecha</label>
            <input id="apply-date" type="date" pInputText min="2000-01-01" max="2100-12-31" [value]="date()" (input)="date.set($any($event.target).value)" />
          </div>
          @if (preview().length > 0) {
            <ul aria-label="Tareas que se van a crear">
              @for (task of preview(); track $index) {
                <li>
                  <span class="title">{{ task.title }}</span>
                  <span class="due" [class.past]="task.past">{{ task.due }}@if (task.past) { · ya pasada}</span>
                </li>
              }
            </ul>
          }
        }

        @if (error() ?? templates.error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }

        <div class="buttons">
          <a class="manage" routerLink="/app/plantillas">{{ templates.templates().length > 0 ? 'Gestionar plantillas' : 'Ir a Plantillas' }}</a>
          <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          @if (!templates.loaded() || templates.templates().length > 0) {
            <p-button type="submit" [label]="submitLabel()" [loading]="saving()" [disabled]="preview().length === 0 || !date()" />
          }
        </div>
      </form>
    </p-dialog>
  `,
})
export class ApplyTemplateDialogComponent {
  protected readonly templates = inject(TaskTemplatesStore);
  private readonly tasksStore = inject(AreaTasksStore);

  protected readonly visible = signal(false);
  protected readonly templateId = signal<string | null>(null);
  protected readonly date = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly preview = computed(() => {
    const template = this.templates.templates().find((t) => t.id === this.templateId());
    const date = this.date();
    const today = todayIso();
    return (template?.tasks ?? []).map(({ title, offsetDays }) => {
      const due = date ? templateDueDate(date, offsetDays) : null;
      return { title, due: due ? formatDueDate(due, today) : offsetLabel(offsetDays), past: !!due && due < today };
    });
  });

  protected readonly submitLabel = computed(() => {
    const count = this.preview().length;
    return count > 0 ? `Crear ${taskCount(count)}` : 'Crear';
  });

  open(): void {
    this.templateId.set(null);
    this.date.set(todayIso());
    this.error.set(null);
    this.visible.set(true);
    void this.templates.load();
  }

  protected async apply(): Promise<void> {
    const id = this.templateId();
    if (!id || !this.date() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.tasksStore.applyTemplate(id, this.date());
      this.visible.set(false);
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.saving.set(false);
    }
  }
}
