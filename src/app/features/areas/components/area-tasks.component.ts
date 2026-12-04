import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import {
  MAX_TASK_TITLE,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TaskStatus,
  TaskSummary,
  formatDueDate,
  isOverdue,
  todayIso,
} from '../../../core/models';
import { AreaTasksStore, TaskView } from '../store/area-tasks.store';

/**
 * Las tareas de un elemento en lista o tablero (specs/tareas «Tareas en la página de elemento en
 * lista o tablero»). La lista agrupa por estado con las hechas al final y plegadas; el tablero
 * cambia el estado al arrastrar entre columnas.
 */
@Component({
  selector: 'app-area-tasks',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonModule,
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    FormsModule,
    InputTextModule,
    NgTemplateOutlet,
    RouterLink,
    SelectButtonModule,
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
      h3 { margin: 0; font-size: 1rem; }
    }

    .controls { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem 1rem; }
    .switch { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.8rem; color: var(--p-text-muted-color); }

    .add { display: flex; gap: 0.5rem; margin-bottom: 0.9rem; input { flex: 1; min-width: 0; } }

    .group h4 {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0.9rem 0 0.4rem;
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--p-text-muted-color);
    }

    .group h4 button {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      cursor: pointer;
    }

    .tasks { display: flex; flex-direction: column; gap: 0.35rem; min-height: 2.5rem; }

    .task {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.55rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--p-border-radius, 8px);
      background: var(--p-content-background);
      color: var(--p-text-color);
      text-decoration: none;
      min-width: 0;

      &:hover { background: var(--p-content-hover-background); }
      .title { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 0.9rem; }
      &.done .title { text-decoration: line-through; color: var(--p-text-muted-color); }
    }

    .meta { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; flex-shrink: 0; font-size: 0.72rem; color: var(--p-text-muted-color); }
    .chip { padding: 0.05rem 0.45rem; border-radius: 999px; background: var(--p-content-hover-background); white-space: nowrap; }
    .chip.high { color: var(--p-red-500, #ef4444); font-weight: 600; }
    .chip.low { opacity: 0.75; }
    .chip.overdue { background: color-mix(in srgb, var(--p-red-500, #ef4444) 15%, transparent); color: var(--p-red-500, #ef4444); font-weight: 600; }
    .chip.area { background: none; border: 1px solid var(--p-content-border-color); }

    .board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem; }

    .column {
      padding: 0.6rem;
      border-radius: var(--p-border-radius-lg, 10px);
      background: var(--p-content-hover-background);
      min-width: 0;

      h4 { margin: 0 0 0.5rem; font-size: 0.8rem; font-weight: 700; display: flex; justify-content: space-between; }
      .task { flex-direction: column; align-items: stretch; cursor: grab; }
      .task .meta { flex-wrap: wrap; }
    }

    .cdk-drag-preview { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2); }
    .cdk-drag-placeholder { opacity: 0.35; }
    .cdk-drop-list-dragging .task:not(.cdk-drag-placeholder) { transition: transform 0.2s ease; }

    .empty { margin: 0.25rem 0; font-size: 0.8rem; color: var(--p-text-muted-color); }

    @media (max-width: 767px) {
      .board { grid-template-columns: 1fr; }
    }
  `],
  template: `
    <div class="bar">
      <h3>Tareas</h3>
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
      <form class="add" (submit)="$event.preventDefault(); add()">
        <input pInputText [value]="newTitle()" (input)="newTitle.set($any($event.target).value)" [attr.maxlength]="maxTitle" placeholder="Nueva tarea…" aria-label="Nueva tarea" />
        <p-button type="submit" icon="pi pi-plus" label="Añadir" [disabled]="!newTitle().trim()" [loading]="store.saving()" />
      </form>
    }

    @if (store.tasks().length === 0 && !store.loading()) {
      <p class="empty">{{ store.includeDescendants() ? 'Ni este elemento ni sus subelementos tienen tareas.' : 'Este elemento no tiene tareas.' }}</p>
    } @else if (store.view() === 'list') {
      @for (status of listStatuses; track status) {
        @let tasks = store.groups()[status];
        @if (status !== 'done' || tasks.length > 0) {
          <div class="group">
            @if (status === 'done') {
              <h4>
                <button type="button" (click)="showDone.set(!showDone())" [attr.aria-expanded]="showDone()">
                  <i [class]="showDone() ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"></i>
                  {{ statusLabel(status) }} · {{ tasks.length }}
                </button>
              </h4>
            } @else {
              <h4>{{ statusLabel(status) }} · {{ tasks.length }}</h4>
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
            <h4><span>{{ statusLabel(status) }}</span><span>{{ tasks.length }}</span></h4>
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
      <a class="task" [routerLink]="['/app/tareas', task.id]" [class.done]="task.status === 'done'">
        <span class="title">{{ task.title }}</span>
        <span class="meta"><ng-container *ngTemplateOutlet="taskMeta; context: { $implicit: task }" /></span>
      </a>
    </ng-template>

    <ng-template #taskMeta let-task>
      @if (showArea(task)) {
        <span class="chip area">{{ task.areaName }}</span>
      }
      <span class="chip" [class.high]="task.priority === 'high'" [class.low]="task.priority === 'low'">{{ priorityLabel(task) }}</span>
      @if (task.dueDate) {
        <span class="chip" [class.overdue]="overdue(task)" [attr.title]="overdue(task) ? 'Vencida' : null">
          <i class="pi pi-calendar" style="font-size: 0.65rem"></i> {{ due(task) }}
        </span>
      }
      @if (task.checklistTotal > 0) {
        <span class="chip"><i class="pi pi-check-square" style="font-size: 0.65rem"></i> {{ task.checklistDone }}/{{ task.checklistTotal }}</span>
      }
    </ng-template>
  `,
})
export class AreaTasksComponent {
  protected readonly store = inject(AreaTasksStore);

  /** El elemento de la página: las tareas de otros (subelementos) llevan su nombre. */
  readonly areaId = input.required<string>();
  /** En un elemento archivado no se crean tareas. */
  readonly canAdd = input(true);

  protected readonly maxTitle = MAX_TASK_TITLE;
  protected readonly statuses = TASK_STATUSES;
  protected readonly listStatuses = TASK_STATUSES;
  protected readonly views: { label: string; value: TaskView }[] = [
    { label: 'Lista', value: 'list' },
    { label: 'Tablero', value: 'board' },
  ];

  protected readonly newTitle = signal('');
  protected readonly showDone = signal(false);
  private readonly today = computed(() => todayIso());

  protected async add(): Promise<void> {
    const title = this.newTitle().trim();
    if (!title) return;
    try {
      await this.store.create({ title });
      this.newTitle.set('');
    } catch {
      // El store ya avisó; se conserva el título escrito.
    }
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

  protected showArea(task: TaskSummary): boolean {
    return this.store.includeDescendants() && task.areaId !== this.areaId();
  }
}
