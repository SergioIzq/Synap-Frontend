import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressBarModule } from 'primeng/progressbar';
import { Goal, dateToIso, formatDueDate, formatGoalValue, todayIso } from '../../../core/models';
import { AreaGoalsStore } from '../store/area-goals.store';
import { AreaTasksStore } from '../store/area-tasks.store';
import { GoalDialogComponent } from './goal-dialog.component';

/**
 * La sección «Objetivos» de la página de elemento (specs/objetivos): los que faltan con su progreso
 * y su fecha, el valor editable en la propia tarjeta y los conseguidos al final, plegados.
 */
@Component({
  selector: 'app-area-goals',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, GoalDialogComponent, InputTextModule, NgTemplateOutlet, ProgressBarModule],
  styles: [`
    :host { display: block; }

    .head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.5rem; }
    h2 { margin: 0; font-size: var(--synap-text-lg); }
    .empty { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .error { margin: 0; font-size: var(--synap-text-sm); color: var(--synap-overdue); }

    ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 0.6rem; }

    .goal {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      min-width: 0;
      padding: 0.75rem 0.85rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
    }
    .top { display: flex; align-items: flex-start; gap: 0.25rem; }
    .title { flex: 1; min-width: 0; margin: 0.25rem 0 0; font-size: var(--synap-text-sm); font-weight: 600; overflow-wrap: anywhere; }
    .description { margin: 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); overflow-wrap: anywhere; white-space: pre-line; }
    .actions { display: flex; flex-shrink: 0; }
    .info { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.35rem 0.75rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .percent { font-weight: 700; color: var(--p-text-color); }
    .value { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
    .value input { width: 7rem; }
    .kash span { flex: 1; min-width: 0; }
    .missing { color: var(--p-text-color); }
    .overdue { color: var(--synap-overdue); font-weight: 600; }
    :host ::ng-deep .p-progressbar { height: 0.4rem; }

    .toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0.75rem 0 0.4rem;
      padding: 0.25rem 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);
      cursor: pointer;
    }
  `],
  template: `
    <div class="head">
      <h2>Objetivos</h2>
      @if (canAdd()) {
        <p-button label="Nuevo objetivo" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="create()" />
      }
    </div>

    @if (store.error(); as message) {
      <p class="error" role="alert">{{ message }}</p>
    } @else if (store.loaded() && store.open().length === 0) {
      <p class="empty">{{ store.achieved().length > 0 ? 'Ningún objetivo pendiente.' : 'Este elemento no tiene objetivos.' }}</p>
    }

    @if (store.open().length > 0) {
      <ul>
        @for (goal of store.open(); track goal.id) {
          <li class="goal"><ng-container *ngTemplateOutlet="card; context: { $implicit: goal }" /></li>
        }
      </ul>
    }

    @if (store.achieved().length > 0) {
      <button type="button" class="toggle" [attr.aria-expanded]="showAchieved()" (click)="showAchieved.set(!showAchieved())">
        <i [class]="showAchieved() ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" style="font-size: var(--synap-text-xs)"></i>
        Conseguidos ({{ store.achieved().length }})
      </button>
      @if (showAchieved()) {
        <ul>
          @for (goal of store.achieved(); track goal.id) {
            <li class="goal"><ng-container *ngTemplateOutlet="card; context: { $implicit: goal }" /></li>
          }
        </ul>
      }
    }

    <ng-template #card let-goal>
      <div class="top">
        <h3 class="title">{{ goal.title }}</h3>
        <span class="actions">
          <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [rounded]="true" [ariaLabel]="'Editar ' + goal.title" (onClick)="edit(goal)" />
          <p-button icon="pi pi-trash" size="small" severity="secondary" [text]="true" [rounded]="true" [ariaLabel]="'Eliminar ' + goal.title" (onClick)="confirmDelete(goal)" />
        </span>
      </div>
      @if (goal.description) {
        <p class="description">{{ goal.description }}</p>
      }

      <p-progressbar [value]="goal.progress" [showValue]="false" [attr.aria-label]="'Progreso de ' + goal.title + ': ' + goal.progress + ' %'" />

      <div class="info">
        @if (goal.measure === 'tasks') {
          <span>{{ goal.tasksTotal === 0 ? 'Sin tareas vinculadas' : goal.tasksDone + ' de ' + goal.tasksTotal + (goal.tasksTotal === 1 ? ' tarea' : ' tareas') }}</span>
        } @else if (goal.achievedAt || goal.kashGoalId) {
          <span>{{ format(goal.currentValue, null) }} de {{ format(goal.targetValue, goal.unit) }}</span>
        } @else {
          <span class="value">
            <input
              #value
              type="number"
              step="0.01"
              pInputText
              size="small"
              [value]="goal.currentValue"
              [attr.aria-label]="'Valor actual de ' + goal.title"
              (change)="saveValue(goal, value)"
            />
            <span>de {{ format(goal.targetValue, goal.unit) }}</span>
          </span>
        }
        <span class="percent">{{ goal.progress }} %</span>
      </div>

      @if (goal.kashGoalId) {
        <div class="info kash">
          @if (store.missingInKash().has(goal.id)) {
            <span class="missing"><i class="pi pi-exclamation-triangle" style="font-size: var(--synap-text-xs)" aria-hidden="true"></i> Este ahorro ya no existe en Kash. Se conserva el último valor.</span>
          } @else {
            <span><i class="pi pi-link" style="font-size: var(--synap-text-xs)" aria-hidden="true"></i> De Kash · actualizado el {{ syncedOn(goal) }}</span>
          }
          <p-button label="Desvincular" size="small" severity="secondary" [text]="true" [ariaLabel]="'Desvincular ' + goal.title + ' de Kash'" [loading]="store.busy() === goal.id" (onClick)="store.unlinkKash(goal.id)" />
        </div>
      }

      <div class="info">
        @if (goal.achievedAt) {
          <span><i class="pi pi-check-circle" style="font-size: var(--synap-text-xs)"></i> Conseguido el {{ achievedOn(goal) }}</span>
          <p-button label="Reabrir" size="small" severity="secondary" [text]="true" [loading]="store.busy() === goal.id" (onClick)="store.setAchieved(goal.id, false)" />
        } @else {
          @if (goal.targetDate) {
            <span class="date" [class.overdue]="overdue(goal)">
              <i class="pi pi-calendar" style="font-size: var(--synap-text-xs)"></i> {{ due(goal) }}{{ overdue(goal) ? ' · vencido' : '' }}
            </span>
          } @else {
            <span>Sin fecha</span>
          }
          <p-button
            class="achieve"
            [label]="goal.progress === 100 ? '¡Al 100 %! Marcar como conseguido' : 'Conseguido'"
            icon="pi pi-check"
            size="small"
            [severity]="goal.progress === 100 ? 'success' : 'secondary'"
            [text]="goal.progress !== 100"
            [loading]="store.busy() === goal.id"
            (onClick)="store.setAchieved(goal.id, true)"
          />
        }
      </div>
    </ng-template>

    <app-goal-dialog />
  `,
})
export class AreaGoalsComponent {
  protected readonly store = inject(AreaGoalsStore);
  private readonly tasksStore = inject(AreaTasksStore);
  private readonly confirmation = inject(ConfirmationService);
  private readonly dialog = viewChild.required(GoalDialogComponent);

  readonly areaId = input.required<string>();
  /** En un elemento archivado no se crean objetivos. */
  readonly canAdd = input(true);

  protected readonly showAchieved = signal(false);
  protected readonly format = formatGoalValue;

  constructor() {
    // Completar o borrar una tarea en la misma página cambia el progreso (specs/objetivos).
    effect(() => {
      if (this.tasksStore.savedChanges() > 0) untracked(() => void this.store.refreshForTasks());
    });
  }

  protected create(): void {
    this.dialog().open(this.areaId());
  }

  protected edit(goal: Goal): void {
    this.dialog().open(this.areaId(), goal);
  }

  /** Al salir del campo o con Enter; vacío o rechazado, vuelve el valor guardado. */
  protected async saveValue(goal: Goal, input: HTMLInputElement): Promise<void> {
    const value = input.valueAsNumber;
    if (Number.isNaN(value) || !(await this.store.setValue(goal.id, value))) {
      input.value = `${goal.currentValue ?? ''}`;
    }
  }

  /** specs/web-experience «Destructive actions require confirmation». */
  protected confirmDelete(goal: Goal): void {
    this.confirmation.confirm({
      header: 'Eliminar objetivo',
      message: `«${goal.title}» se eliminará definitivamente. Sus tareas se conservan. ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.store.delete(goal.id),
    });
  }

  protected overdue(goal: Goal): boolean {
    return !!goal.targetDate && goal.targetDate < todayIso();
  }

  protected due(goal: Goal): string {
    return formatDueDate(goal.targetDate!);
  }

  /** «23 dic, 13:05», en la hora del dispositivo. */
  protected syncedOn(goal: Goal): string {
    return new Date(goal.kashSyncedAt!).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  protected achievedOn(goal: Goal): string {
    return formatDueDate(dateToIso(new Date(goal.achievedAt!)));
  }
}
