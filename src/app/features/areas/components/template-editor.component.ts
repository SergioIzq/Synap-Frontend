import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Dialog, DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TextareaModule } from 'primeng/textarea';
import {
  MAX_TASK_DESCRIPTION,
  MAX_TASK_TITLE,
  MAX_TEMPLATE_NAME,
  MAX_TEMPLATE_OFFSET,
  MAX_TEMPLATE_TASKS,
  TASK_PRIORITY_LABELS,
  TaskPriority,
  TaskTemplate,
  TaskTemplateInput,
  TaskTemplateItem,
} from '../../../core/models';
import { NotificationService } from '../../../core/services/notification.service';
import { TaskTemplatesStore } from '../store/task-templates.store';

type OffsetKind = 'none' | 'same' | 'before' | 'after';

/** Una tarea tal como se edita: el plazo en palabras y los pasos como texto, uno por línea. */
interface Draft {
  key: number;
  title: string;
  description: string;
  priority: TaskPriority;
  steps: string;
  offset: OffsetKind;
  days: string;
  open: boolean;
}

const COPY = ' (copia)';

/**
 * Crear, editar o duplicar una plantilla (specs/plantillas-tareas «Página Plantillas»). Cerrarlo con
 * cambios sin guardar pide confirmación, también con Esc, «Atrás» o al salir de la página.
 */
@Component({
  selector: 'app-template-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DialogModule, FormsModule, InputTextModule, SelectButtonModule, SelectModule, TextareaModule],
  host: { '(window:beforeunload)': 'warnUnload($event)' },
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label, .label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input, textarea { width: 100%; min-width: 0; }
    textarea { resize: vertical; }
    ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
    li {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.6rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
    }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
    .row .days { width: 5rem; }
    .tools { display: flex; margin-left: auto; }
    .details { display: flex; flex-direction: column; gap: 0.6rem; }
    .error { margin: 0; font-size: var(--synap-text-xs); color: var(--synap-overdue); }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog
      [header]="id() ? 'Editar plantilla' : 'Nueva plantilla'"
      [visible]="visible()"
      (visibleChange)="onVisible($event)"
      [modal]="true"
      [style]="{ width: 'min(620px, calc(100vw - 2rem))' }"
      [draggable]="false"
    >
      <form ngNoForm novalidate (submit)="$event.preventDefault(); save()">
        <div>
          <label for="template-name">Nombre</label>
          <input id="template-name" pInputText [value]="name()" (input)="name.set($any($event.target).value)"
            [attr.maxlength]="maxName" placeholder="Ej.: Viaje, Asignatura nueva" autocomplete="off" />
        </div>

        <div>
          <span class="label">Tareas</span>
          <ol>
            @for (task of tasks(); track task.key; let i = $index; let first = $first; let last = $last) {
              <li [attr.aria-label]="'Tarea ' + (i + 1)">
                <input pInputText [id]="'template-title-' + task.key" [value]="task.title" (input)="patch(task.key, { title: $any($event.target).value })"
                  [attr.maxlength]="maxTitle" placeholder="Título de la tarea" [attr.aria-label]="'Título de la tarea ' + (i + 1)" autocomplete="off" />
                <div class="row">
                  @if (task.offset === 'before' || task.offset === 'after') {
                    <input class="days" type="number" min="1" [attr.max]="maxOffset" step="1" inputmode="numeric" pInputText size="small"
                      [value]="task.days" (input)="patch(task.key, { days: $any($event.target).value })" [attr.aria-label]="'Días de plazo de la tarea ' + (i + 1)" />
                  }
                  <p-select [options]="offsets" optionLabel="label" optionValue="value" size="small" appendTo="body"
                    [ngModel]="task.offset" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch(task.key, { offset: $event })"
                    [ariaLabel]="'Plazo de la tarea ' + (i + 1)" />
                  <p-button [label]="task.open ? 'Menos' : 'Detalles'" size="small" severity="secondary" [text]="true"
                    [icon]="task.open ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
                    [ariaLabel]="(task.open ? 'Ocultar' : 'Mostrar') + ' los detalles de la tarea ' + (i + 1)"
                    (onClick)="patch(task.key, { open: !task.open })" />
                  <span class="tools">
                    <p-button icon="pi pi-arrow-up" size="small" severity="secondary" [text]="true" [rounded]="true"
                      [attr.id]="'template-up-' + task.key" [disabled]="first" [ariaLabel]="'Subir la tarea ' + (i + 1)" (onClick)="move(i, -1)" />
                    <p-button icon="pi pi-arrow-down" size="small" severity="secondary" [text]="true" [rounded]="true"
                      [attr.id]="'template-down-' + task.key" [disabled]="last" [ariaLabel]="'Bajar la tarea ' + (i + 1)" (onClick)="move(i, 1)" />
                    <p-button icon="pi pi-times" size="small" severity="danger" [text]="true" [rounded]="true"
                      [disabled]="tasks().length === 1" [ariaLabel]="'Quitar la tarea ' + (i + 1)" (onClick)="remove(task.key)" />
                  </span>
                </div>
                @if (task.open) {
                  <div class="details">
                    <div>
                      <label [for]="'template-steps-' + task.key">Pasos, uno por línea</label>
                      <textarea [id]="'template-steps-' + task.key" pTextarea rows="3" [value]="task.steps"
                        (input)="patch(task.key, { steps: $any($event.target).value })"></textarea>
                    </div>
                    <div>
                      <label [for]="'template-description-' + task.key">Descripción</label>
                      <textarea [id]="'template-description-' + task.key" pTextarea rows="2" [value]="task.description" [attr.maxlength]="maxDescription"
                        (input)="patch(task.key, { description: $any($event.target).value })"></textarea>
                    </div>
                    <div>
                      <span class="label" [id]="'template-priority-' + task.key">Prioridad</span>
                      <p-selectbutton [options]="priorities" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small"
                        [ngModel]="task.priority" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch(task.key, { priority: $event })"
                        [ariaLabelledBy]="'template-priority-' + task.key" />
                    </div>
                  </div>
                }
              </li>
            }
          </ol>
        </div>

        <div>
          <p-button label="Añadir tarea" icon="pi pi-plus" size="small" severity="secondary" [outlined]="true"
            [disabled]="tasks().length >= maxTasks" (onClick)="add()" />
        </div>

        @if (error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }

        <div class="buttons">
          <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="requestClose()" />
          <p-button type="submit" label="Guardar" [loading]="saving()" [disabled]="!valid()" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class TemplateEditorComponent {
  private readonly store = inject(TaskTemplatesStore);
  private readonly confirmation = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = viewChild.required(Dialog);

  protected readonly visible = signal(false);
  protected readonly id = signal<string | null>(null);
  protected readonly name = signal('');
  protected readonly tasks = signal<Draft[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly valid = computed(() => !!this.name().trim() && this.tasks().every((task) => task.title.trim()));

  protected readonly maxName = MAX_TEMPLATE_NAME;
  protected readonly maxTasks = MAX_TEMPLATE_TASKS;
  protected readonly maxOffset = MAX_TEMPLATE_OFFSET;
  protected readonly maxTitle = MAX_TASK_TITLE;
  protected readonly maxDescription = MAX_TASK_DESCRIPTION;
  protected readonly offsets: { label: string; value: OffsetKind }[] = [
    { label: 'Sin fecha', value: 'none' },
    { label: 'El mismo día', value: 'same' },
    { label: 'Días antes', value: 'before' },
    { label: 'Días después', value: 'after' },
  ];
  protected readonly priorities = (['low', 'medium', 'high'] as const).map((value) => ({ label: TASK_PRIORITY_LABELS[value], value }));

  private nextKey = 0;
  /** Lo que había al abrir, para saber si hay cambios. */
  private initial = '';

  /** Vacío, con una plantilla para editarla, o con `copy` para partir de ella sin guardar nada. */
  open(template: TaskTemplate | null = null, copy = false): void {
    this.id.set(copy ? null : (template?.id ?? null));
    const name = template?.name ?? '';
    this.name.set(copy ? name.slice(0, MAX_TEMPLATE_NAME - COPY.length) + COPY : name);
    this.tasks.set(template ? template.tasks.map((task) => this.draft(task)) : [this.draft()]);
    this.error.set(null);
    this.initial = this.snapshot();
    this.visible.set(true);
  }

  /** Deja pasar sin cambios; con cambios, pregunta. Lo usa también la ruta (`canDeactivate`). */
  canClose(): boolean | Promise<boolean> {
    if (!this.dirty()) return true;
    return new Promise((resolve) =>
      this.confirmation.confirm({
        header: 'Cambios sin guardar',
        message: 'Lo que has cambiado en esta plantilla se perderá. ¿Continuar?',
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: 'Descartar',
        rejectLabel: 'Seguir editando',
        acceptButtonProps: { severity: 'danger' },
        rejectButtonProps: { severity: 'secondary', text: true },
        accept: () => resolve(true),
        reject: () => resolve(false),
      }),
    );
  }

  protected warnUnload(event: Event): void {
    if (this.dirty()) event.preventDefault();
  }

  /** El diálogo ya se ha dado por cerrado: con cambios se vuelve a abrir en el acto, antes de preguntar. */
  protected onVisible(visible: boolean): void {
    if (visible) return;
    if (this.dirty() || this.saving()) this.dialog().visible.set(true);
    void this.requestClose();
  }

  protected async requestClose(): Promise<void> {
    if (!this.saving() && (await this.canClose())) this.visible.set(false);
  }

  protected patch(key: number, change: Partial<Draft>): void {
    this.tasks.update((tasks) => tasks.map((task) => (task.key === key ? { ...task, ...change } : task)));
  }

  protected add(): void {
    const task = this.draft();
    this.tasks.update((tasks) => [...tasks, task]);
    this.focus(`template-title-${task.key}`);
  }

  protected remove(key: number): void {
    this.tasks.update((tasks) => tasks.filter((task) => task.key !== key));
  }

  protected move(index: number, step: -1 | 1): void {
    const tasks = [...this.tasks()];
    const [task] = tasks.splice(index, 1);
    tasks.splice(index + step, 0, task);
    this.tasks.set(tasks);
    // Al llegar al borde ese botón se desactiva: el foco pasa al contrario.
    const edge = step < 0 ? index + step === 0 : index + step === tasks.length - 1;
    this.focus(`template-${step < 0 !== edge ? 'up' : 'down'}-${task.key}`);
  }

  protected async save(): Promise<void> {
    if (!this.valid() || this.saving()) return;
    const wrong = this.tasks().findIndex((task) => offsetOf(task) === undefined);
    if (wrong >= 0) {
      this.error.set(`Tarea ${wrong + 1}: indica los días del plazo, entre 1 y ${MAX_TEMPLATE_OFFSET}.`);
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.store.save(this.id(), this.input());
      this.visible.set(false);
      this.notifications.success('Plantilla guardada');
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.saving.set(false);
    }
  }

  private input(): TaskTemplateInput {
    return {
      name: this.name().trim(),
      tasks: this.tasks().map((task) => ({
        title: task.title.trim(),
        description: task.description.trim() ? task.description : null,
        priority: task.priority,
        checklist: task.steps.split(/\r?\n/).map((step) => step.trim()).filter(Boolean),
        offsetDays: offsetOf(task) ?? null,
      })),
    };
  }

  private draft(task?: TaskTemplateItem): Draft {
    const days = task?.offsetDays ?? null;
    return {
      key: this.nextKey++,
      title: task?.title ?? '',
      description: task?.description ?? '',
      priority: task?.priority ?? 'medium',
      steps: task?.checklist.join('\n') ?? '',
      offset: days === null ? 'none' : days === 0 ? 'same' : days < 0 ? 'before' : 'after',
      days: `${Math.abs(days ?? 0) || 1}`,
      open: false,
    };
  }

  private dirty(): boolean {
    return this.visible() && this.snapshot() !== this.initial;
  }

  /** Lo que el usuario ha escrito, sin qué tareas están desplegadas. */
  private snapshot(): string {
    return JSON.stringify([this.name(), this.tasks().map(({ open: _, ...task }) => task)]);
  }

  /** Tras pintar el cambio: el campo, o el botón que hay dentro de `p-button`. */
  private focus(id: string): void {
    setTimeout(() => {
      document.querySelector<HTMLElement>(`input#${id}, #${id} button`)?.focus();
    });
  }
}

/** Los días con signo; undefined si el número no vale. */
function offsetOf({ offset, days }: Draft): number | null | undefined {
  if (offset === 'none') return null;
  if (offset === 'same') return 0;
  const count = Number(days);
  if (!Number.isInteger(count) || count < 1 || count > MAX_TEMPLATE_OFFSET) return undefined;
  return offset === 'before' ? -count : count;
}
