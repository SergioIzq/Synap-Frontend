import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TextareaModule } from 'primeng/textarea';
import {
  Goal,
  GoalInput,
  GoalMeasure,
  KashGoalOption,
  MAX_GOAL_DESCRIPTION,
  MAX_GOAL_TASKS,
  MAX_GOAL_TITLE,
  MAX_GOAL_UNIT,
  formatGoalValue,
} from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { GoalService } from '../../../core/services/api/goal.service';
import { DatePickerComponent } from '../../../shared/components/date-picker.component';
import { AreaGoalsStore } from '../store/area-goals.store';

interface TaskOption {
  value: string;
  label: string;
}

/**
 * Crear o editar un objetivo (specs/objetivos). La forma de medir solo se elige al crear. Las tareas
 * que se ofrecen son las del elemento y sus descendientes, más las ya vinculadas que estén fuera.
 */
@Component({
  selector: 'app-goal-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DatePickerComponent, DialogModule, FormsModule, InputTextModule, MultiSelectModule, SelectButtonModule, SelectModule, TextareaModule],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label, .label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input, textarea { width: 100%; min-width: 0; }
    textarea { resize: vertical; }
    .values { display: grid; grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); gap: 0.6rem; }
    :host ::ng-deep .p-multiselect, :host ::ng-deep .p-select { width: 100%; }
    .hint { margin: 0.3rem 0 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .error { margin: 0; font-size: var(--synap-text-xs); color: var(--synap-overdue); }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog
      [header]="editing() ? 'Editar objetivo' : 'Nuevo objetivo'"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [dismissableMask]="true"
      [style]="{ width: 'min(480px, calc(100vw - 2rem))' }"
      [draggable]="false"
    >
      <form ngNoForm (submit)="$event.preventDefault(); save()">
        <div>
          <label for="goal-title">Título</label>
          <input id="goal-title" pInputText [value]="title()" (input)="title.set($any($event.target).value)"
            [attr.maxlength]="maxTitle" placeholder="Ej.: Aprobar Cálculo, Ahorrar 3.000 €" autocomplete="off" />
        </div>

        <div>
          <label for="goal-description">Descripción (opcional)</label>
          <textarea id="goal-description" pTextarea rows="2" [value]="description()"
            (input)="description.set($any($event.target).value)" [attr.maxlength]="maxDescription"></textarea>
        </div>

        <div>
          <label for="goal-date">Fecha objetivo (opcional)</label>
          <app-date-picker inputId="goal-date" [(value)]="targetDate" />
        </div>

        @if (!editing()) {
          <div>
            <span class="label" id="goal-measure">Cómo se mide</span>
            <p-selectbutton
              name="measure"
              [options]="measures"
              [ngModel]="measure()"
              (ngModelChange)="changeMeasure($event)"
              optionLabel="label"
              optionValue="value"
              [allowEmpty]="false"
              ariaLabelledBy="goal-measure"
            />
          </div>
        }

        @if (measure() === 'value') {
          @if (editing()?.kashGoalId) {
            <p class="hint">El valor y la meta vienen de Kash. Para cambiarlos, hazlo allí o desvincula el objetivo.</p>
          } @else if (kashGoals().length > 0) {
            <div>
              <label for="goal-kash">Ahorro de Kash (opcional)</label>
              <p-select
                inputId="goal-kash"
                name="kash"
                [options]="kashGoals()"
                [ngModel]="kashGoal()"
                (ngModelChange)="chooseKash($event)"
                optionLabel="name"
                placeholder="Sin vincular"
                [showClear]="true"
                [panelStyle]="{ 'max-width': 'min(440px, calc(100vw - 2.4rem))' }"
                appendTo="body"
              />
              @if (kashGoal(); as chosen) {
                <p class="hint">{{ format(chosen.saved, null) }} de {{ format(chosen.target, '€') }}. El valor y la meta se actualizarán desde Kash.</p>
              }
            </div>
          } @else if (kashHint(); as hint) {
            <p class="hint">{{ hint }}</p>
          }
        }

        @if (measure() === 'value' && !fromKash()) {
          <div class="values">
            <div>
              <label for="goal-start">Valor inicial</label>
              <input id="goal-start" type="number" step="0.01" pInputText [value]="start()" (input)="start.set($any($event.target).value)" placeholder="0" />
            </div>
            <div>
              <label for="goal-target">Meta</label>
              <input id="goal-target" type="number" step="0.01" pInputText [value]="target()" (input)="target.set($any($event.target).value)" />
            </div>
            <div>
              <label for="goal-unit">Unidad</label>
              <input id="goal-unit" pInputText [value]="unit()" (input)="unit.set($any($event.target).value)"
                [attr.maxlength]="maxUnit" placeholder="€, kg…" autocomplete="off" />
            </div>
          </div>
        } @else if (measure() === 'tasks') {
          <div>
            <label for="goal-tasks">Tareas vinculadas</label>
            <p-multiselect
              inputId="goal-tasks"
              name="tasks"
              [options]="options()"
              [ngModel]="taskIds()"
              (ngModelChange)="taskIds.set($event ?? [])"
              optionLabel="label"
              optionValue="value"
              placeholder="Elige tareas"
              [filter]="true"
              filterPlaceHolder="Buscar tarea"
              emptyMessage="Este elemento no tiene tareas."
              emptyFilterMessage="Ninguna tarea coincide."
              [maxSelectedLabels]="1"
              selectedItemsLabel="{0} tareas"
              [showToggleAll]="false"
              [selectionLimit]="maxTasks"
              [loading]="loadingTasks()"
              appendTo="body"
            />
            <p class="hint">El progreso son las hechas sobre las vinculadas.</p>
          </div>
        }

        @if (error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }

        <div class="buttons">
          <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" [label]="editing() ? 'Guardar' : 'Crear'" [loading]="saving()" [disabled]="!valid()" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class GoalDialogComponent {
  private readonly store = inject(AreaGoalsStore);
  private readonly areaService = inject(AreaService);
  private readonly goalService = inject(GoalService);

  protected readonly visible = signal(false);
  protected readonly editing = signal<Goal | null>(null);
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly targetDate = signal('');
  protected readonly measure = signal<GoalMeasure>('tasks');
  /** Como texto del campo: vacío es «sin valor», que no es 0. */
  protected readonly start = signal('');
  protected readonly target = signal('');
  protected readonly unit = signal('');
  protected readonly taskIds = signal<string[]>([]);
  protected readonly options = signal<TaskOption[]>([]);
  protected readonly loadingTasks = signal(false);
  protected readonly kashGoals = signal<KashGoalOption[]>([]);
  protected readonly kashGoal = signal<KashGoalOption | null>(null);
  /** Por qué no hay ahorros que elegir, solo con Kash conectado. */
  protected readonly kashHint = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /** El valor, la meta y la unidad los pone Kash. */
  protected readonly fromKash = computed(() => this.kashGoal() !== null || !!this.editing()?.kashGoalId);
  protected readonly valid = computed(
    () => this.title().trim().length > 0 && (this.measure() === 'tasks' || this.fromKash() || this.target().trim().length > 0),
  );
  protected readonly format = formatGoalValue;

  protected readonly measures: { label: string; value: GoalMeasure }[] = [
    { label: 'Por tareas', value: 'tasks' },
    { label: 'Por un valor', value: 'value' },
  ];
  protected readonly maxTitle = MAX_GOAL_TITLE;
  protected readonly maxDescription = MAX_GOAL_DESCRIPTION;
  protected readonly maxUnit = MAX_GOAL_UNIT;
  protected readonly maxTasks = MAX_GOAL_TASKS;

  private opens = 0;

  /** Abre el diálogo vacío o con los datos del objetivo a editar. */
  open(areaId: string, goal: Goal | null = null): void {
    this.editing.set(goal);
    this.title.set(goal?.title ?? '');
    this.description.set(goal?.description ?? '');
    this.targetDate.set(goal?.targetDate ?? '');
    this.measure.set(goal?.measure ?? 'tasks');
    this.start.set(goal?.startValue?.toString() ?? '');
    this.target.set(goal?.targetValue?.toString() ?? '');
    this.unit.set(goal?.unit ?? '');
    this.taskIds.set(goal?.tasks.map((t) => t.id) ?? []);
    this.kashGoals.set([]);
    this.kashGoal.set(null);
    this.kashHint.set(null);
    this.error.set(null);
    this.visible.set(true);
    this.opens++;
    if (this.measure() === 'tasks') void this.loadTasks(areaId, goal);
    // Uno vinculado ya tiene su ahorro y uno conseguido no se puede vincular.
    else if (!goal?.kashGoalId && !goal?.achievedAt) void this.loadKash();
  }

  protected changeMeasure(measure: GoalMeasure): void {
    this.measure.set(measure);
    if (measure === 'tasks') this.chooseKash(null);
    else if (this.kashGoals().length === 0) void this.loadKash();
  }

  /** Al crear propone el nombre y la fecha del ahorro, sin pisar lo que haya escrito el usuario. */
  protected chooseKash(goal: KashGoalOption | null): void {
    const previous = this.kashGoal();
    this.kashGoal.set(goal);
    if (this.editing()) return;
    if (!this.title().trim() || this.title() === previous?.name) this.title.set(goal?.name ?? '');
    if (!this.targetDate() || this.targetDate() === previous?.deadline) this.targetDate.set(goal?.deadline ?? '');
  }

  /** Sin bloquear el formulario: si Kash tarda o falla, se puede poner el valor a mano. */
  private async loadKash(): Promise<void> {
    const open = this.opens;
    let hint: string | null = 'No se ha podido consultar Kash para elegir un ahorro.';
    try {
      const { status, goals } = await firstValueFrom(this.goalService.kashGoals());
      if (open !== this.opens) return;
      this.kashGoals.set(goals);
      if (status === 'not_connected') hint = null;
      if (status === 'needs_reconnect') hint = 'Para elegir un ahorro de Kash, vuelve a conectarlo en Configuración.';
      if (status === 'ok') hint = 'No tienes objetivos de ahorro en Kash para vincular.';
    } catch {
      if (open !== this.opens) return;
    }
    this.kashHint.set(hint);
  }

  private async loadTasks(areaId: string, goal: Goal | null): Promise<void> {
    const option = (t: { id: string; title: string; areaId: string; areaName: string }): TaskOption => ({
      value: t.id,
      label: t.areaId === areaId ? t.title : `${t.title} · ${t.areaName}`,
    });
    const linked = goal?.tasks ?? [];
    this.options.set(linked.map(option));
    this.loadingTasks.set(true);
    try {
      const tasks = await firstValueFrom(this.areaService.tasks(areaId, true));
      const ids = new Set(tasks.map((t) => t.id));
      this.options.set([...tasks, ...linked.filter((t) => !ids.has(t.id))].map(option));
    } catch {
      this.error.set('No se pudieron cargar las tareas. Cierra y vuelve a intentarlo.');
    } finally {
      this.loadingTasks.set(false);
    }
  }

  protected async save(): Promise<void> {
    if (!this.valid() || this.saving()) return;
    const byValue = this.measure() === 'value';
    const input: GoalInput = {
      title: this.title().trim(),
      description: this.description().trim() || null,
      targetDate: this.targetDate() || null,
      ...(this.fromKash()
        ? this.kashGoal() && { kashGoalId: this.kashGoal()!.id }
        : byValue
        ? { startValue: Number(this.start() || 0), targetValue: Number(this.target()), unit: this.unit().trim() || null }
        : { taskIds: this.taskIds() }),
    };
    this.saving.set(true);
    this.error.set(null);
    try {
      const goal = this.editing();
      if (goal) await this.store.update(goal.id, input);
      else await this.store.create(this.measure(), input);
      this.visible.set(false);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'No se pudo guardar el objetivo.');
    } finally {
      this.saving.set(false);
    }
  }
}
