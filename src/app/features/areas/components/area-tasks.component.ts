import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { ButtonModule } from 'primeng/button';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TaskStatus,
  TaskSummary,
  describeRecurrence,
  durationLabel,
  formatDueDate,
  isOverdue,
  todayIso,
} from '../../../core/models';
import { TimeBlockActions } from '../../calendar/services/time-block-actions.service';
import { AreaTasksStore, TaskView } from '../store/area-tasks.store';
import { ConfirmationService } from 'primeng/api';
import { SwipeDeleteDirective } from '../../../shared/directives/swipe-delete.directive';
import { ApplyTemplateDialogComponent } from './apply-template-dialog.component';
import { TaskQuickCreateComponent } from './task-quick-create.component';

/**
 * Las tareas de un elemento en lista o tablero (specs/tareas «Tareas en la página de elemento en
 * lista o tablero»). La lista agrupa por estado con las hechas al final y plegadas, y despliega la
 * checklist de cada tarea para marcarla allí mismo; el tablero cambia el estado al arrastrar entre
 * columnas.
 */
@Component({
  selector: 'app-area-tasks',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ApplyTemplateDialogComponent,
    ButtonModule,
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    SelectButtonModule,
    SwipeDeleteDirective,
    TaskQuickCreateComponent,
    ToggleSwitchModule,
  ],
  styles: [`
    :host { display: block; }

    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      margin-bottom: 0.75rem;
      h2 { margin: 0; font-size: var(--synap-text-lg); }
    }

    .from-template { margin: -0.5rem 0 0.5rem; }
    .controls { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem 1rem; }
    .switch { display: inline-flex; align-items: center; gap: 0.4rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .group h3 {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0.9rem 0 0.4rem;
      font-size: var(--synap-text-xs);
      font-weight: 700;
      color: var(--p-text-muted-color);
    }

    .group h3 button {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }

    .tasks { display: flex; flex-direction: column; gap: 0.35rem; min-height: 2.5rem; }

    .task {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.55rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
      color: var(--p-text-color);
      text-decoration: none;
      min-width: 0;

      &:hover { background: var(--p-content-hover-background); }
      .title { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: var(--synap-text-sm); }
      &.done .title { text-decoration: line-through; color: var(--p-text-muted-color); }
    }

    .task .title-link { flex: 1; min-width: 0; color: inherit; text-decoration: none; }

    .chip.toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      border: 0;
      font: inherit;
      color: inherit;
      cursor: pointer;
      &:hover, &[aria-expanded='true'] { color: var(--p-text-color); }
    }

    .checklist {
      list-style: none;
      margin: -0.15rem 0 0.2rem;
      padding: 0.35rem 0.7rem 0.45rem 1.4rem;
      border: 1px solid var(--p-content-border-color);
      border-top: 0;
      border-radius: 0 0 var(--synap-radius-control) var(--synap-radius-control);
      font-size: var(--synap-text-sm);

      label { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.2rem 0; cursor: pointer; overflow-wrap: anywhere; }
      input { margin-top: 0.15rem; accent-color: var(--p-primary-color); cursor: pointer; }
      .checked { text-decoration: line-through; color: var(--p-text-muted-color); }
    }

    .row.open > .task { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }

    .meta { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; flex-shrink: 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .chip { padding: 0.05rem 0.45rem; border-radius: 999px; background: var(--p-content-hover-background); white-space: nowrap; }
    .chip.high { color: var(--synap-overdue); font-weight: 600; }
    .chip.overdue { background: color-mix(in srgb, var(--synap-overdue) 9%, transparent); color: var(--synap-overdue); font-weight: 600; }
    .chip.area { background: none; border: 1px solid var(--p-content-border-color); }

    .board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem; }

    .column {
      padding: 0.6rem;
      border-radius: var(--synap-radius-card);
      background: var(--p-content-hover-background);
      min-width: 0;

      h3 { margin: 0 0 0.5rem; font-size: var(--synap-text-xs); font-weight: 700; display: flex; justify-content: space-between; }
      .task { flex-direction: column; align-items: stretch; cursor: grab; }
      .task .meta { flex-wrap: wrap; }
    }

    .cdk-drag-preview { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2); }
    .cdk-drag-placeholder { opacity: 0.35; }
    .cdk-drop-list-dragging .task:not(.cdk-drag-placeholder) { transition: transform 0.2s ease; }

    .empty { margin: 0.25rem 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    @media (max-width: 767px) {
      .board { grid-template-columns: 1fr; }
    }
  `],
  template: `
    <div class="bar">
      <h2>Tareas</h2>
      <div class="controls">
        <label class="switch">
          <p-toggleswitch [ngModel]="store.includeDescendants()" (ngModelChange)="store.setIncludeDescendants($event)" inputId="with-descendants" />
          Incluir subelementos
        </label>
        <p-selectbutton
          [options]="views"
          optionLabel="label"
          optionValue="value"
          [allowEmpty]="false"
          size="small"
          [ngModel]="store.view()"
          (ngModelChange)="store.setView($event)"
          aria-label="Vista de tareas"
        />
      </div>
    </div>

    @if (canAdd()) {
      <app-task-quick-create />
      <div class="from-template">
        <p-button label="Desde plantilla" icon="pi pi-clone" size="small" severity="secondary" [text]="true" (onClick)="templates.open()" />
      </div>
      <app-apply-template-dialog #templates />
    }

    @if (store.tasks().length === 0 && !store.loading()) {
      <p class="empty">{{ store.includeDescendants() ? 'Ni este elemento ni sus subelementos tienen tareas.' : 'Este elemento no tiene tareas.' }}</p>
    } @else if (store.view() === 'list') {
      @for (status of listStatuses; track status) {
        @let tasks = store.groups()[status];
        @if (status !== 'done' || tasks.length > 0) {
          <div class="group">
            @if (status === 'done') {
              <h3>
                <button type="button" (click)="showDone.set(!showDone())" [attr.aria-expanded]="showDone()">
                  <i [class]="showDone() ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"></i>
                  {{ statusLabel(status) }} · {{ tasks.length }}
                </button>
              </h3>
            } @else {
              <h3>{{ statusLabel(status) }} · {{ tasks.length }}</h3>
            }
            @if (status !== 'done' || showDone()) {
              <div class="tasks">
                @for (task of tasks; track task.id) {
                  <ng-container *ngTemplateOutlet="taskRow; context: { $implicit: task }" />
                } @empty {
                  <p class="empty">Ninguna.</p>
                }
              </div>
            }
          </div>
        }
      }
    } @else {
      <div class="board" cdkDropListGroup>
        @for (status of statuses; track status) {
          @let tasks = store.groups()[status];
          <section class="column" [attr.aria-label]="statusLabel(status)">
            <h3><span>{{ statusLabel(status) }}</span><span>{{ tasks.length }}</span></h3>
            <div class="tasks" cdkDropList [cdkDropListData]="status" (cdkDropListDropped)="drop($event)">
              @for (task of tasks; track task.id) {
                <a class="task" cdkDrag [cdkDragData]="task" [routerLink]="['/app/tareas', task.id]" [class.done]="task.status === 'done'">
                  <span class="title">{{ task.title }}</span>
                  <span class="meta"><ng-container *ngTemplateOutlet="taskMeta; context: { $implicit: task }" /></span>
                </a>
              }
            </div>
          </section>
        }
      </div>
    }

    <ng-template #taskRow let-task>
      @let open = expanded().has(task.id);
      <div class="row" [class.open]="open" swipeDelete (swipeDelete)="confirmDelete(task)">
        <div class="task" [class.done]="task.status === 'done'">
          <a class="title title-link" [routerLink]="['/app/tareas', task.id]">{{ task.title }}</a>
          <span class="meta">
            <ng-container *ngTemplateOutlet="taskMeta; context: { $implicit: task, inList: true }" />
            @if (task.checklistTotal > 0) {
              <button
                type="button"
                class="chip toggle"
                (click)="toggleChecklist(task.id)"
                [attr.aria-expanded]="open"
                [attr.aria-controls]="'checklist-' + task.id"
                [attr.aria-label]="'Checklist: ' + task.checklistDone + ' de ' + task.checklistTotal"
              >
                <i class="pi pi-check-square" style="font-size: var(--synap-text-xs)"></i> {{ task.checklistDone }}/{{ task.checklistTotal }}
                <i [class]="open ? 'pi pi-chevron-up' : 'pi pi-chevron-down'" style="font-size: var(--synap-text-xs)"></i>
              </button>
            }
          </span>
        </div>
        @if (open) {
          <ul class="checklist" [id]="'checklist-' + task.id">
            @for (item of store.checklists()[task.id] ?? []; track item.id) {
              <li>
                <label>
                  <input type="checkbox" [checked]="item.done" (change)="store.toggleItem(task.id, item.id, $any($event.target).checked)" />
                  <span [class.checked]="item.done">{{ item.text }}</span>
                </label>
              </li>
            } @empty {
              <li class="empty">Cargando…</li>
            }
          </ul>
        }
      </div>
    </ng-template>

    <ng-template #taskMeta let-task let-inList="inList">
      @if (showArea(task)) {
        <span class="chip area">{{ task.areaName }}</span>
      }
      <span class="chip" [class.high]="task.priority === 'high'" [class.low]="task.priority === 'low'">{{ priorityLabel(task) }}</span>
      @if (task.dueDate) {
        <span class="chip" [class.overdue]="overdue(task)" [attr.title]="overdue(task) ? 'Vencida' : null">
          <i class="pi pi-calendar" style="font-size: var(--synap-text-xs)"></i> {{ due(task) }}
        </span>
      }
      @if (task.estimatedMinutes) {
        <span class="chip" title="Duración estimada"><i class="pi pi-stopwatch" style="font-size: var(--synap-text-xs)" aria-hidden="true"></i> {{ duration(task.estimatedMinutes) }}</span>
      }
      @if (task.recurrence) {
        <span class="chip" [attr.title]="ruleOf(task.recurrence)" [attr.aria-label]="'Se repite: ' + ruleOf(task.recurrence)">
          <i class="pi pi-replay" style="font-size: var(--synap-text-xs)"></i>
        </span>
      }
      @if (task.checklistTotal > 0 && !inList) {
        <span class="chip"><i class="pi pi-check-square" style="font-size: var(--synap-text-xs)"></i> {{ task.checklistDone }}/{{ task.checklistTotal }}</span>
      }
    </ng-template>
  `,
})
export class AreaTasksComponent {
  protected readonly store = inject(AreaTasksStore);
  private readonly confirmation = inject(ConfirmationService);
  private readonly timeBlocks = inject(TimeBlockActions);

  /** Deslizar una tarea en el móvil: la misma confirmación que en su detalle (specs/experiencia-movil). */
  protected async confirmDelete(task: TaskSummary): Promise<void> {
    const blocks = await this.timeBlocks.deleteTaskWarning(task.id);
    this.confirmation.confirm({
      header: 'Eliminar tarea',
      message: `«${task.title}» y su checklist se eliminarán definitivamente. Sus recordatorios se conservan sin enlace.${blocks} ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.store.delete(task.id),
    });
  }

  /** El elemento de la página: las tareas de otros (subelementos) llevan su nombre. */
  readonly areaId = input.required<string>();
  /** En un elemento archivado no se crean tareas. */
  readonly canAdd = input(true);

  protected readonly statuses = TASK_STATUSES;
  protected readonly duration = durationLabel;
  protected readonly listStatuses = TASK_STATUSES;
  protected readonly views: { label: string; value: TaskView }[] = [
    { label: 'Lista', value: 'list' },
    { label: 'Tablero', value: 'board' },
  ];

  protected readonly showDone = signal(false);
  /** Tareas de la lista con la checklist desplegada. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  private readonly today = computed(() => todayIso());

  protected toggleChecklist(taskId: string): void {
    const next = new Set(this.expanded());
    if (next.delete(taskId)) {
      this.expanded.set(next);
      return;
    }
    this.expanded.set(next.add(taskId));
    void this.store.loadChecklist(taskId);
  }

  protected drop(event: CdkDragDrop<TaskStatus>): void {
    if (event.previousContainer === event.container) return;
    const task = event.item.data as TaskSummary;
    void this.store.setStatus(task.id, event.container.data);
  }

  protected statusLabel(status: TaskStatus): string {
    return TASK_STATUS_LABELS[status];
  }

  protected priorityLabel(task: TaskSummary): string {
    return TASK_PRIORITY_LABELS[task.priority];
  }

  protected overdue(task: TaskSummary): boolean {
    return isOverdue(task, this.today());
  }

  protected due(task: TaskSummary): string {
    return formatDueDate(task.dueDate!, this.today());
  }

  /** La regla en palabras, para el título del icono de repetición. */
  protected ruleOf(recurrence: string): string {
    return describeRecurrence(recurrence);
  }

  protected showArea(task: TaskSummary): boolean {
    return this.store.includeDescendants() && task.areaId !== this.areaId();
  }
}
