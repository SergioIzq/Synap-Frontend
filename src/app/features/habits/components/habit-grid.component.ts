import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  Habit,
  HabitDayState,
  WEEK_DAYS,
  areaTone,
  canMarkHabitDay,
  habitDayState,
  habitGridWeeks,
  parseDay,
} from '../../../core/models';
import { HabitsStore } from '../store/habits.store';

const STATE_LABELS: Record<HabitDayState, string> = {
  done: 'cumplido',
  missed: 'fallado',
  pending: 'pendiente',
  off: 'no programado',
  future: 'futuro',
};

/**
 * Las últimas 8 semanas de un hábito, de lunes a domingo (specs/habitos «[FRONT] Página Hábitos»).
 * Los días que la API admite (hoy y los 7 anteriores, programados) son botones; el resto, solo lectura.
 */
@Component({
  selector: 'app-habit-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; }
    .grid { display: grid; grid-template-columns: repeat(7, 1.35rem); gap: 0.25rem; }
    .head { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); text-align: center; }
    .cell {
      width: 1.35rem; height: 1.35rem; border-radius: 4px; padding: 0; border: 1px solid transparent;
      background: var(--p-content-hover-background);
    }
    .cell.done { background: var(--habit-color); }
    .cell.missed { background: color-mix(in srgb, var(--synap-overdue) 25%, transparent); }
    .cell.pending { border-color: var(--habit-color); background: none; }
    .cell.off { background: none; border: 1px dashed var(--p-content-border-color); opacity: 0.5; }
    .cell.future { visibility: hidden; }
    button.cell { cursor: pointer; }
    button.cell:hover { outline: 2px solid var(--habit-color); outline-offset: 1px; }
    button.cell:disabled { cursor: progress; opacity: 0.6; }
  `],
  template: `
    <div class="grid" role="grid" [attr.aria-label]="'Últimas semanas de ' + habit().name" [style.--habit-color]="color()">
      @for (d of weekDays; track d.value) {
        <span class="head" aria-hidden="true">{{ d.short }}</span>
      }
      @for (week of weeks(); track $index) {
        @for (day of week; track day) {
          @if (canMark(day)) {
            <button type="button" [class]="'cell ' + state(day)" [disabled]="store.busy().has(habit().id + ':' + day)"
              [attr.aria-pressed]="state(day) === 'done'" [attr.aria-label]="label(day)" [title]="label(day)"
              (click)="store.setDay(habit(), day, state(day) !== 'done')"></button>
          } @else {
            <span [class]="'cell ' + state(day)" role="gridcell" [attr.aria-label]="label(day)" [title]="label(day)"></span>
          }
        }
      }
    </div>
  `,
})
export class HabitGridComponent {
  protected readonly store = inject(HabitsStore);

  readonly habit = input.required<Habit>();
  readonly today = input.required<string>();

  protected readonly weekDays = WEEK_DAYS;
  protected readonly weeks = computed(() => habitGridWeeks(this.today()));
  protected readonly color = computed(() => areaTone(this.habit().color) ?? 'var(--p-primary-color)');

  protected state(day: string): HabitDayState {
    return habitDayState(this.habit(), day, this.today());
  }

  protected canMark(day: string): boolean {
    return canMarkHabitDay(this.habit(), day, this.today());
  }

  protected label(day: string): string {
    const date = parseDay(day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${date}: ${STATE_LABELS[this.state(day)]}`;
  }
}
