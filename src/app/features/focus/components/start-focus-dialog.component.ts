import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { FocusTarget, TaskSummary } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { TaskService } from '../../../core/services/api/task.service';
import { FocusStore } from '../../../core/stores/focus.store';
import { CYCLE_LIMITS, FocusCycle, cycleError, readFocusArea } from '../../../core/utils/focus-preferences';
import { FocusReturn } from '../../../core/utils/focus-return';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { AreaPickerComponent } from '../../areas/components/area-picker.component';
import { AreasStore } from '../../areas/store/areas.store';

type TaskOption = Pick<TaskSummary, 'id' | 'title' | 'areaId'> & { areaName?: string };

/** Empezar un pomodoro (specs/sesiones-pomodoro «Empezar desde donde se trabaja» y «Ajustar el ciclo»). */
@Component({
  selector: 'app-start-focus-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AreaPickerComponent, ButtonModule, DialogModule, FormsModule, InputTextModule, MessageModule, RouterLink, SelectModule],
  styles: [`
    form { display: flex; flex-direction: column; gap: 1rem; }
    .label { display: block; margin-bottom: 0.35rem; font-size: var(--synap-text-sm); font-weight: 600; }
    .minutes { display: flex; align-items: center; gap: 0.5rem; }
    .minutes input { width: 5.5rem; }
    :host ::ng-deep .task .p-select { width: 100%; }
    .option { display: flex; flex-direction: column; min-width: 0; }
    .option small, .hint { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .hint { margin: 0.35rem 0 0; }
    .invalid { margin: 0.35rem 0 0; font-size: var(--synap-text-xs); color: var(--synap-overdue); }
    summary { cursor: pointer; font-size: var(--synap-text-sm); font-weight: 600; }
    .cycle { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); gap: 0.75rem 1rem; margin-top: 0.75rem; }
    .cycle .label { font-weight: 500; }
    p { margin: 0 0 1rem; }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog header="Empezar un pomodoro" [visible]="visible()" (visibleChange)="$event || close()" (onHide)="focusReturn.restore()" [modal]="true" [dismissableMask]="true"
      [draggable]="false" [style]="{ width: 'min(440px, calc(100vw - 2rem))' }">
      @if (areas.loaded() && areas.options().length === 0) {
        <p>El tiempo se dedica a un ámbito, como «Trabajo» o «Estudio», y todavía no tienes ninguno.</p>
        <div class="buttons">
          <p-button label="Ir a crear un ámbito" icon="pi pi-sitemap" routerLink="/app/ambitos" (onClick)="close()" />
        </div>
      } @else {
        <form ngNoForm novalidate (submit)="$event.preventDefault(); start()">
          @if (error() || areas.error(); as message) {
            <p-message severity="error">{{ message }}</p-message>
          }
          <div>
            <span class="label" aria-hidden="true">Ámbito o elemento</span>
            <app-area-picker [options]="areas.options()" [value]="areaId()" (valueChange)="changeArea($event)" [clearable]="false"
              placeholder="Elige en qué vas a trabajar" ariaLabel="Ámbito o elemento" />
          </div>
          <div class="task">
            <label class="label" for="focus-task">Tarea (opcional)</label>
            <p-select inputId="focus-task" [options]="tasks()" optionLabel="title" optionValue="id" [filter]="tasks().length > 6" filterBy="title"
              [showClear]="true" placeholder="Sin tarea concreta" appendTo="body" [disabled]="!areaId()"
              [emptyMessage]="loadingTasks() ? 'Cargando…' : 'No hay tareas pendientes'" emptyFilterMessage="Ninguna tarea coincide"
              [ngModel]="taskId()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="taskId.set($event ?? null)">
              <ng-template #item let-task>
                <span class="option"><span>{{ task.title }}</span>@if (task.areaName) { <small>{{ task.areaName }}</small> }</span>
              </ng-template>
            </p-select>
            @if (tasksError()) { <p class="hint" role="alert">No se pudieron cargar las tareas. Puedes empezar sin elegir ninguna.</p> }
          </div>
          <div>
            <label class="label" for="focus-minutes">Duración</label>
            <span class="minutes">
              <input id="focus-minutes" type="number" inputmode="numeric" pInputText [min]="limits.focus.min" [max]="limits.focus.max" [value]="draft().focus"
                (input)="edit('focus', $any($event.target).value)" (change)="remember()" [attr.aria-invalid]="!!errors().focus" aria-describedby="focus-minutes-error" />
              minutos
            </span>
            <p class="invalid" id="focus-minutes-error" role="alert">{{ errors().focus }}</p>
          </div>
          <details>
            <summary>Descansos</summary>
            <div class="cycle">
              @for (field of breakFields; track field.key) {
                <div>
                  <label class="label" [for]="'focus-' + field.key">{{ field.label }}</label>
                  <span class="minutes">
                    <input [id]="'focus-' + field.key" type="number" inputmode="numeric" pInputText [min]="limits[field.key].min" [max]="limits[field.key].max"
                      [value]="draft()[field.key]" (input)="edit(field.key, $any($event.target).value)" (change)="remember()"
                      [attr.aria-invalid]="!!errors()[field.key]" [attr.aria-describedby]="'focus-error-' + field.key" />
                    {{ field.unit }}
                  </span>
                  <p class="invalid" [id]="'focus-error-' + field.key" role="alert">{{ errors()[field.key] }}</p>
                </div>
              }
            </div>
          </details>
          <p class="hint">Con la web cerrada o el móvil bloqueado no suena al terminar, pero el tiempo se guarda igual.</p>
          <div class="buttons">
            <p-button type="button" label="Cancelar" severity="secondary" [text]="true" (onClick)="close()" />
            <p-button type="submit" label="Empezar" icon="pi pi-play" [loading]="store.busy()" [disabled]="!areaId() || !!errors().focus" />
          </div>
        </form>
      }
    </p-dialog>
  `,
})
export class StartFocusDialogComponent {
  protected readonly store = inject(FocusStore);
  protected readonly areas = inject(AreasStore);
  private readonly areaService = inject(AreaService);
  private readonly taskService = inject(TaskService);

  protected readonly focusReturn = new FocusReturn();
  protected readonly limits = CYCLE_LIMITS;
  protected readonly breakFields: { key: Exclude<keyof FocusCycle, 'focus'>; label: string; unit: string }[] = [
    { key: 'shortBreak', label: 'Descanso corto', unit: 'minutos' },
    { key: 'longBreak', label: 'Descanso largo', unit: 'minutos' },
    { key: 'every', label: 'Uno largo cada', unit: 'pomodoros' },
  ];

  protected readonly visible = computed(() => this.store.request() !== null);
  protected readonly areaId = signal<string | null>(null);
  protected readonly taskId = signal<string | null>(null);
  protected readonly tasks = signal<TaskOption[]>([]);
  protected readonly loadingTasks = signal(false);
  protected readonly tasksError = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Lo que hay escrito, aunque no valga. */
  protected readonly draft = signal<FocusCycle>(this.store.cycle());
  protected readonly errors = computed(() => {
    const draft = this.draft();
    return Object.fromEntries((Object.keys(draft) as (keyof FocusCycle)[]).map((key) => [key, cycleError(key, draft[key])])) as Record<keyof FocusCycle, string | null>;
  });

  constructor() {
    effect(() => {
      const target = this.store.request();
      if (!target) return;
      this.focusReturn.remember();
      untracked(() => void this.fill(target));
    });
  }

  private async fill(target: FocusTarget): Promise<void> {
    this.error.set(null);
    this.draft.set(this.store.cycle());
    this.areaId.set(target.areaId ?? null);
    this.taskId.set(target.taskId ?? null);
    this.tasks.set(
      target.taskId && target.taskTitle ? [{ id: target.taskId, title: target.taskTitle, areaId: target.areaId ?? '' }] : [],
    );
    await this.areas.ensureLoaded();

    let areaId = target.areaId ?? null;
    if (!areaId && target.taskId) {
      // Un bloque del calendario solo conoce su tarea.
      try {
        const task = await firstValueFrom(this.taskService.get(target.taskId));
        if (this.store.request() !== target) return;
        areaId = task.areaId;
        this.tasks.set([{ id: task.id, title: task.title, areaId }]);
      } catch (err) {
        if (this.store.request() === target) this.error.set(apiErrorMessage(err, 'No se pudo cargar la tarea.'));
      }
    }
    if (this.store.request() !== target) return;
    // Sin origen, el último usado aquí, si todavía existe.
    areaId ??= target.taskId ? null : readFocusArea();
    if (!this.areas.node(areaId)) areaId = target.areaId && !this.areas.loaded() ? target.areaId : null;
    this.areaId.set(areaId);
    if (areaId) await this.loadTasks(areaId);
  }

  protected changeArea(areaId: string | null): void {
    if (areaId === this.areaId()) return;
    this.areaId.set(areaId);
    this.taskId.set(null);
    this.tasks.set([]);
    if (areaId) void this.loadTasks(areaId);
  }

  private async loadTasks(areaId: string): Promise<void> {
    this.loadingTasks.set(true);
    this.tasksError.set(false);
    try {
      const tasks = (await firstValueFrom(this.areaService.tasks(areaId, true))).filter((task) => task.status !== 'done');
      if (areaId !== this.areaId()) return;
      const chosen = this.tasks().find((task) => task.id === this.taskId());
      this.tasks.set(chosen && !tasks.some((task) => task.id === chosen.id) ? [chosen, ...tasks] : tasks);
    } catch {
      if (areaId === this.areaId()) this.tasksError.set(true);
    } finally {
      if (areaId === this.areaId()) this.loadingTasks.set(false);
    }
  }

  protected edit(field: keyof FocusCycle, value: string): void {
    this.draft.update((draft) => ({ ...draft, [field]: value.trim() === '' ? NaN : Number(value) }));
  }

  /** Se recuerda lo que vale; lo que no, se queda escrito con su error. */
  protected remember(): void {
    const draft = this.draft();
    const errors = this.errors();
    const valid = Object.fromEntries(Object.entries(draft).filter(([key]) => !errors[key as keyof FocusCycle]));
    this.store.setCycle({ ...this.store.cycle(), ...valid });
  }

  protected async start(): Promise<void> {
    const areaId = this.areaId();
    if (!areaId || this.errors().focus || this.store.busy()) return;
    this.remember();
    this.error.set(null);
    try {
      const task = this.tasks().find((t) => t.id === this.taskId());
      await this.store.start(areaId, task?.id ?? null, this.draft().focus);
    } catch (err) {
      this.error.set(apiErrorMessage(err, 'No se pudo empezar el pomodoro.'));
    }
  }

  protected close(): void {
    this.store.closeRequest();
  }
}
