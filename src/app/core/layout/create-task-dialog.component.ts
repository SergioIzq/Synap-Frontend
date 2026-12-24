import { ChangeDetectionStrategy, Component, inject, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { MAX_TASK_TITLE, TASK_PRIORITY_LABELS, TaskInput, TaskPriority } from '../models';
import { TaskService } from '../services/api/task.service';
import { NotificationService } from '../services/notification.service';
import { apiErrorMessage } from '../utils/http-errors';
import { DatePickerComponent } from '../../shared/components/date-picker.component';
import { DurationPickerComponent } from '../../shared/components/duration-picker.component';
import { AreaPickerComponent } from '../../features/areas/components/area-picker.component';
import { AreasStore } from '../../features/areas/store/areas.store';
import { PlanOnCreateComponent } from '../../features/calendar/components/plan-on-create.component';
import { TimeBlockDialogComponent } from '../../features/calendar/components/time-block-dialog.component';

/** «Crear › Tarea» (specs/web-experience «Botón Crear en escritorio»): título, elemento, fecha límite, prioridad y duración, sin salir de la página. */
@Component({
  selector: 'app-create-task-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AreaPickerComponent, ButtonModule, DatePickerComponent, DialogModule, DurationPickerComponent, FormsModule, InputTextModule, MessageModule,
    PlanOnCreateComponent, RouterLink, SelectButtonModule, TimeBlockDialogComponent,
  ],
  styles: [`
    form { display: flex; flex-direction: column; gap: 1rem; }
    .label { display: block; margin-bottom: 0.35rem; font-size: var(--synap-text-sm); font-weight: 600; }
    input { width: 100%; }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: 1rem; }
    app-duration-picker { display: flex; }
    p { margin: 0 0 1rem; }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog header="Nueva tarea" [visible]="visible()" (visibleChange)="visible.set($event)" [modal]="true" [dismissableMask]="true"
      [draggable]="false" [style]="{ width: 'min(440px, calc(100vw - 2rem))' }">
      @if (areas.loaded() && areas.options().length === 0) {
        <p>Cada tarea pertenece a un ámbito, como «Trabajo» o «Casa», y todavía no tienes ninguno.</p>
        <div class="buttons">
          <p-button label="Ir a crear un ámbito" icon="pi pi-sitemap" routerLink="/app/ambitos" (onClick)="visible.set(false)" />
        </div>
      } @else {
        <form ngNoForm novalidate (submit)="$event.preventDefault(); save()">
          @if (error() || areas.error(); as message) {
            <p-message severity="error">{{ message }}</p-message>
          }
          <div>
            <label class="label" for="create-task-title">Título</label>
            <input id="create-task-title" pInputText autofocus [value]="title()" (input)="title.set($any($event.target).value)"
              [attr.maxlength]="maxTitle" autocomplete="off" />
          </div>
          <div>
            <span class="label" aria-hidden="true">Ámbito o elemento</span>
            <app-area-picker [options]="areas.options()" [(value)]="areaId" [clearable]="false" placeholder="Elige dónde va" ariaLabel="Ámbito o elemento" />
          </div>
          <div>
            <span class="label" aria-hidden="true">Prioridad</span>
            <p-selectbutton [options]="priorities" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small"
              [ngModel]="priority()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="priority.set($event)" aria-label="Prioridad" />
          </div>
          <div class="row">
            <div>
              <label class="label" for="create-task-due">Fecha límite</label>
              <app-date-picker inputId="create-task-due" size="small" [(value)]="dueDate" />
            </div>
            <div>
              <label class="label" for="create-task-estimate">Duración estimada</label>
              <app-duration-picker inputId="create-task-estimate" [(value)]="estimatedMinutes" />
            </div>
          </div>
          <app-plan-on-create [dueDate]="dueDate()" [estimatedMinutes]="estimatedMinutes()" />
          <div class="buttons">
            <p-button type="button" label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
            <p-button type="submit" label="Crear tarea" [loading]="saving()" [disabled]="!title().trim() || !areaId()" />
          </div>
        </form>
      }
    </p-dialog>

    <app-time-block-dialog (changed)="changed.emit()" />
  `,
})
export class CreateTaskDialogComponent {
  protected readonly areas = inject(AreasStore);
  private readonly tasks = inject(TaskService);
  private readonly notifications = inject(NotificationService);

  /** Se ha creado o se le ha reservado tiempo: el shell recarga la página si lo muestra. */
  readonly changed = output<void>();

  private readonly planOnCreate = viewChild(PlanOnCreateComponent);
  private readonly blockDialog = viewChild.required(TimeBlockDialogComponent);

  protected readonly maxTitle = MAX_TASK_TITLE;
  protected readonly priorities: { label: string; value: TaskPriority }[] = (['low', 'medium', 'high'] as const).map((value) => ({
    label: TASK_PRIORITY_LABELS[value],
    value,
  }));
  protected readonly visible = signal(false);
  protected readonly title = signal('');
  protected readonly areaId = signal<string | null>(null);
  protected readonly priority = signal<TaskPriority>('medium');
  protected readonly dueDate = signal('');
  protected readonly estimatedMinutes = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  open(): void {
    this.title.set('');
    this.priority.set('medium');
    this.dueDate.set('');
    this.estimatedMinutes.set(null);
    this.error.set(null);
    this.visible.set(true);
    // El último elemento elegido se conserva, salvo que ya no exista.
    void this.areas.ensureLoaded().then(() => {
      if (!this.areas.node(this.areaId())) this.areaId.set(null);
    });
  }

  protected async save(): Promise<void> {
    const title = this.title().trim();
    const areaId = this.areaId();
    if (!title || !areaId || this.saving()) return;

    const input: TaskInput = {
      title,
      priority: this.priority(),
      dueDate: this.dueDate() || null,
      ...(this.estimatedMinutes() ? { estimatedMinutes: this.estimatedMinutes() } : {}),
    };
    // Se mira antes de crear: al cerrarse el diálogo la casilla deja de existir.
    const plan = this.planOnCreate()?.active() ?? false;
    let id: string;

    this.saving.set(true);
    this.error.set(null);
    try {
      id = await firstValueFrom(this.tasks.create(areaId, input));
    } catch (err) {
      this.error.set(apiErrorMessage(err, 'No se pudo crear la tarea.'));
      return;
    } finally {
      this.saving.set(false);
    }
    this.visible.set(false);
    this.notifications.success('Tarea creada', `En ${this.areas.node(areaId)?.name ?? 'su ámbito'}`);
    void this.areas.refreshCounters();
    this.changed.emit();
    if (plan) {
      this.blockDialog().openReserve({ id, areaId, title, estimatedMinutes: input.estimatedMinutes, dueDate: input.dueDate, justCreated: true });
    }
  }
}
