import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild, viewChildren } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import {
  MAX_CHECKLIST_ITEMS,
  MAX_CHECKLIST_TEXT,
  MAX_TASK_TITLE,
  TASK_PRIORITY_LABELS,
  TaskInput,
  TaskPriority,
} from '../../../core/models';
import { DatePickerComponent } from '../../../shared/components/date-picker.component';
import { DurationPickerComponent } from '../../../shared/components/duration-picker.component';
import { RecurrencePickerComponent } from '../../../shared/components/recurrence-picker.component';
import { PlanOnCreateComponent } from '../../calendar/components/plan-on-create.component';
import { TimeBlockDialogComponent } from '../../calendar/components/time-block-dialog.component';
import { AreaTasksStore } from '../store/area-tasks.store';

/**
 * Formulario de creación de tareas de la página de elemento (specs/tareas «[FRONT] Crear una tarea
 * completa desde la página de elemento», crear-tarea-con-checklist D3). Con solo el título crea la
 * tarea como hasta ahora; al escribirlo se despliegan los pasos de la checklist, la prioridad y la
 * fecha límite, y todo se crea en una sola petición.
 */
@Component({
  selector: 'app-task-quick-create',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DatePickerComponent, DurationPickerComponent, FormsModule, InputTextModule, PlanOnCreateComponent, RecurrencePickerComponent, SelectButtonModule, TimeBlockDialogComponent],
  styles: [`
    :host { display: block; margin-bottom: 0.9rem; }
    .title-row { display: flex; gap: 0.5rem; input { flex: 1; min-width: 0; } }

    .more {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-top: 0.5rem;
      padding: 0.6rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
    }

    .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
    .steps li { display: flex; align-items: center; gap: 0.4rem; input { flex: 1; min-width: 0; } }
    .steps .pi-circle { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .props { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
    .props app-date-picker { width: 9.5rem; }
    .hint { margin: 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
  `],
  template: `
    <form (submit)="$event.preventDefault(); submit()" aria-label="Nueva tarea">
      <div class="title-row">
        <input pInputText [value]="title()" (input)="title.set($any($event.target).value)" [attr.maxlength]="maxTitle" placeholder="Nueva tarea…" aria-label="Nueva tarea" />
        <p-button type="submit" icon="pi pi-plus" label="Añadir" [disabled]="!title().trim()" [loading]="store.saving()" />
      </div>

      @if (expanded()) {
        <div class="more">
          <ol class="steps" aria-label="Pasos de la checklist">
            @for (step of steps(); track $index; let i = $index) {
              <li>
                <i class="pi pi-circle" aria-hidden="true"></i>
                <input
                  #stepInput
                  pInputText
                  size="small"
                  [value]="step"
                  [attr.maxlength]="maxText"
                  placeholder="Añadir un paso…"
                  [attr.aria-label]="'Paso ' + (i + 1)"
                  (input)="setStep(i, $any($event.target).value)"
                  (keydown)="onStepKeydown($event, i)"
                  (paste)="onStepPaste($event, i)"
                />
                @if (steps().length > 1) {
                  <p-button icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Quitar paso" (onClick)="removeStep(i)" />
                }
              </li>
            }
          </ol>
          <p class="hint">Enter añade otro paso · pegar varias líneas crea un paso por línea</p>

          <div class="props">
            <p-selectbutton
              [options]="priorities"
              optionLabel="label"
              optionValue="value"
              [allowEmpty]="false"
              size="small"
              [ngModel]="priority()"
              [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="priority.set($event)"
              aria-label="Prioridad"
            />
            <app-date-picker size="small" [(value)]="dueDate" ariaLabel="Fecha límite" />
            <app-duration-picker [(value)]="estimatedMinutes" />
            <app-recurrence-picker [dueDate]="dueDate()" [(value)]="recurrence" />
          </div>
          <app-plan-on-create [dueDate]="dueDate()" [estimatedMinutes]="estimatedMinutes()" />
        </div>
      }
    </form>

    <app-time-block-dialog />
  `,
})
export class TaskQuickCreateComponent {
  protected readonly store = inject(AreaTasksStore);

  protected readonly maxTitle = MAX_TASK_TITLE;
  protected readonly maxText = MAX_CHECKLIST_TEXT;
  protected readonly priorities: { label: string; value: TaskPriority }[] = (['low', 'medium', 'high'] as const).map((value) => ({
    label: TASK_PRIORITY_LABELS[value],
    value,
  }));

  protected readonly title = signal('');
  /** Siempre hay al menos un paso (vacío) para escribir. */
  protected readonly steps = signal<string[]>(['']);
  protected readonly priority = signal<TaskPriority>('medium');
  protected readonly dueDate = signal('');
  protected readonly recurrence = signal<string | null>(null);
  protected readonly estimatedMinutes = signal<number | null>(null);

  /** Se despliega al escribir un título y se pliega al vaciar el título y los pasos. */
  protected readonly expanded = computed(() => !!this.title().trim() || this.steps().some((s) => s.trim()));

  private readonly planOnCreate = viewChild(PlanOnCreateComponent);
  private readonly blockDialog = viewChild.required(TimeBlockDialogComponent);
  private readonly stepInputs = viewChildren<ElementRef<HTMLInputElement>>('stepInput');

  protected setStep(index: number, value: string): void {
    this.steps.update((steps) => steps.map((s, i) => (i === index ? value : s)));
  }

  protected removeStep(index: number): void {
    this.steps.update((steps) => (steps.length > 1 ? steps.filter((_, i) => i !== index) : ['']));
  }

  protected onStepKeydown(event: KeyboardEvent, index: number): void {
    if (event.isComposing) return;

    if (event.key === 'Enter') {
      // No envía el formulario: añade un paso debajo.
      event.preventDefault();
      if (this.steps().length >= MAX_CHECKLIST_ITEMS) return;
      this.steps.update((steps) => [...steps.slice(0, index + 1), '', ...steps.slice(index + 1)]);
      this.focusStep(index + 1);
      return;
    }

    if (event.key === 'Backspace' && !this.steps()[index] && this.steps().length > 1) {
      event.preventDefault();
      this.removeStep(index);
      this.focusStep(Math.max(0, index - 1));
    }
  }

  /** Un texto de varias líneas se convierte en un paso por línea no vacía, sin pasar de 100. */
  protected onStepPaste(event: ClipboardEvent, index: number): void {
    const text = event.clipboardData?.getData('text') ?? '';
    if (!/\r?\n/.test(text)) return;

    event.preventDefault();
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim().slice(0, MAX_CHECKLIST_TEXT))
      .filter((line) => line);
    if (lines.length === 0) return;

    const steps = this.steps();
    // Un paso vacío se sustituye; uno con texto se conserva y las líneas van detrás.
    const before = steps.slice(0, steps[index].trim() ? index + 1 : index);
    const after = steps.slice(index + 1);
    const added = lines.slice(0, Math.max(0, MAX_CHECKLIST_ITEMS - before.length - after.length));
    const next = [...before, ...added, ...after];
    this.steps.set(next.length > 0 ? next : ['']);
    this.focusStep(Math.max(0, before.length + added.length - 1));
  }

  protected async submit(): Promise<void> {
    const title = this.title().trim();
    if (!title) return;

    const checklist = this.steps()
      .map((s) => s.trim())
      .filter((s) => s);
    const input: TaskInput = {
      title,
      priority: this.priority(),
      dueDate: this.dueDate() || null,
      ...(checklist.length > 0 ? { checklist } : {}),
      ...(this.dueDate() && this.recurrence() ? { recurrence: this.recurrence() } : {}),
      ...(this.estimatedMinutes() ? { estimatedMinutes: this.estimatedMinutes() } : {}),
    };

    const plan = this.planOnCreate()?.active() ?? false;

    try {
      const created = await this.store.create(input);
      this.reset();
      if (plan && created) {
        this.blockDialog().openReserve({ ...created, title, estimatedMinutes: input.estimatedMinutes, dueDate: input.dueDate, justCreated: true });
      }
    } catch {
      // El store ya avisó; se conserva todo lo escrito.
    }
  }

  private reset(): void {
    this.title.set('');
    this.steps.set(['']);
    this.priority.set('medium');
    this.dueDate.set('');
    this.recurrence.set(null);
    this.estimatedMinutes.set(null);
  }

  /** Tras el siguiente render, cuando el input del paso ya existe. */
  private focusStep(index: number): void {
    setTimeout(() => this.stepInputs()[index]?.nativeElement.focus());
  }
}
