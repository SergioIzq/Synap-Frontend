import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { FocusTotals, durationLabel, focusLabel, pomodoros } from '../../../core/models';
import { FocusService } from '../../../core/services/api/focus.service';
import { FocusStore } from '../../../core/stores/focus.store';

/**
 * «Tiempo dedicado» de una tarea o de un elemento con sus descendientes (specs/tareas y
 * specs/ambitos). Se pide aparte: si falla, el resto de la página se ve igual.
 */
@Component({
  selector: 'app-focus-time',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule],
  styles: [`
    :host { display: block; }
    section { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; }
    :host(.boxed) section { margin-top: 1.25rem; padding: 1rem 1.15rem; border: 1px solid var(--p-content-border-color); border-radius: var(--synap-radius-card); background: var(--p-content-background); }
    h2 { margin: 0 0 0.3rem; font-size: var(--synap-text-lg); }
    :host(.boxed) h2 { font-size: var(--synap-text-sm); }
    p { margin: 0; font-size: var(--synap-text-sm); }
    .muted { color: var(--p-text-muted-color); }
    .over { color: var(--synap-warn); font-weight: 600; }
  `],
  template: `
    @if (totals()?.totalSeconds || reserved() || failed() || canStart()) {
      <section [attr.aria-labelledby]="headingId()">
        <div>
          <h2 [id]="headingId()">Tiempo dedicado</h2>
          @if (failed()) {
            <p class="muted">No se ha podido leer.</p>
          } @else if (totals(); as t) {
            @if (!taskId() && reserved()) {
              <p>{{ label(t.weekSeconds) }} de {{ label(reserved()) }} {{ reserved() < 3600 ? 'reservados' : 'reservadas' }} esta semana</p>
              @if (t.totalSeconds) { <p class="muted">{{ label(t.totalSeconds) }} en total, {{ count(t.totalCompleted) }}</p> }
            } @else if (!t.totalSeconds) {
              <p class="muted">Todavía nada.</p>
            } @else if (taskId()) {
              <p>{{ label(t.totalSeconds) }}@if (estimatedMinutes(); as minutes) { de {{ duration(minutes) }}}</p>
              @if (over(); as extra) { <p class="over"><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ extra }} más de lo estimado</p> }
              <p class="muted">{{ count(t.totalCompleted) }}</p>
            } @else {
              <p>{{ label(t.weekSeconds) }} esta semana</p>
              <p class="muted">{{ label(t.totalSeconds) }} en total, {{ count(t.totalCompleted) }}</p>
            }
          }
        </div>
        @if (canStart()) {
          <p-button label="Empezar pomodoro" icon="pi pi-play" size="small" severity="secondary" [outlined]="true" (onClick)="start()" />
        }
      </section>
    }
  `,
})
export class FocusTimeComponent {
  private readonly service = inject(FocusService);
  private readonly store = inject(FocusStore);

  readonly areaId = input.required<string>();
  /** Con tarea, el tiempo es el de la tarea. */
  readonly taskId = input<string | null>(null);
  readonly taskTitle = input<string | null>(null);
  readonly estimatedMinutes = input<number | null>(null);
  /** Falso en una tarea hecha o en un elemento archivado. */
  readonly canStart = input(true);

  protected readonly label = focusLabel;
  protected readonly duration = durationLabel;
  protected readonly count = (n: number) => `${pomodoros(n)} ${n === 1 ? 'completo' : 'completos'}`;
  protected readonly headingId = computed(() => `focus-time-${this.taskId() ?? this.areaId()}`);
  protected readonly totals = signal<FocusTotals | null>(null);
  protected readonly failed = signal(false);

  /** Lo reservado esta semana para el elemento y lo que cuelga de él; 0 si no hay o no se conoce. */
  protected readonly reserved = computed(() => this.totals()?.weekReservedSeconds ?? 0);

  protected readonly over = computed(() => {
    const estimated = this.estimatedMinutes();
    const extra = (this.totals()?.totalSeconds ?? 0) - (estimated ?? 0) * 60;
    return estimated && extra >= 60 ? focusLabel(extra) : null;
  });

  private loaded = '';

  constructor() {
    effect(() => {
      this.store.changes();
      this.reload();
    });
  }

  /** También la llama la página cuando cambia el tiempo reservado. */
  reload(): void {
    const taskId = this.taskId();
    const areaId = this.areaId();
    void this.load(taskId ?? areaId, taskId ? { taskId } : { areaId });
  }

  private async load(key: string, target: { taskId: string } | { areaId: string }): Promise<void> {
    // Al cambiar de tarea o de elemento no se queda a la vista el tiempo de la anterior.
    if (key !== this.loaded) this.totals.set(null);
    this.loaded = key;
    try {
      const totals = await firstValueFrom(this.service.totals(target));
      if (key !== this.loaded) return;
      this.totals.set(totals);
      this.failed.set(false);
    } catch {
      if (key === this.loaded) this.failed.set(true);
    }
  }

  protected start(): void {
    this.store.open({ areaId: this.areaId(), taskId: this.taskId(), taskTitle: this.taskTitle() });
  }
}
