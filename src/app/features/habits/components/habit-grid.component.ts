import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  Habit,
  HabitDayState,
  WEEK_DAYS,
  areaTone,
  canMarkHabitDay,
  habitDayState,
  parseDay,
} from '../../../core/models';
import { HabitsStore } from '../store/habits.store';

const STATE_LABELS: Record<HabitDayState, string> = {
  done: 'cumplido',
  missed: 'fallado',
  pending: 'pendiente',
  off: 'no programado',
  before: 'antes de crearlo',
  future: 'futuro',
};

/** El estado se lee también sin color. */
const STATE_ICONS: Partial<Record<HabitDayState, string>> = {
  done: 'pi pi-check',
  missed: 'pi pi-times',
  off: 'pi pi-minus',
};

/**
 * Las semanas que recibe de un hábito, de lunes a domingo (specs/habitos «[FRONT] Página Hábitos»).
 * Los días que la API admite (hoy y los 7 anteriores, programados) son botones; el resto, solo lectura.
 */
@Component({
  selector: 'app-habit-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; }
    .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.25rem; }
    .head { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); text-align: center; }
    .cell {
      display: grid; place-items: center; height: 1.5rem; padding: 0; border: 1px solid transparent; border-radius: 6px;
      background: none; color: var(--p-text-muted-color);
    }
    .cell i { font-size: 0.7rem; }
    .large .cell { height: 2.5rem; border-radius: var(--synap-radius-control); }
    .large .cell i { font-size: var(--synap-text-md); }
    .cell.done { background: var(--habit-color); color: var(--synap-page-bg); }
    .cell.missed { background: color-mix(in srgb, var(--synap-overdue) 18%, transparent); color: var(--synap-overdue); }
    .cell.pending { border: 2px solid var(--habit-color); }
    .cell.off i { opacity: 0.6; }
    .cell.before { visibility: hidden; }
    .cell.future { border: 1px dashed var(--p-content-border-color); }
    button.cell { cursor: pointer; }
    button.cell:hover, button.cell:focus-visible { outline: 2px solid var(--habit-color); outline-offset: 1px; }
    button.cell[aria-disabled='true'] { cursor: progress; opacity: 0.6; }
  `],
  template: `
    <div class="grid" role="group" [class.large]="large()" [attr.aria-label]="heading() + ' de ' + habit().name" [style.--habit-color]="color()">
      @for (d of weekDays; track d.value) {
        <span class="head" aria-hidden="true">{{ d.short }}</span>
      }
      @for (week of weeks(); track $index) {
        @for (day of week; track day) {
          @if (canMark(day)) {
            <button type="button" [class]="'cell ' + state(day)" [attr.aria-disabled]="busy(day) || null"
              [attr.aria-pressed]="state(day) === 'done'" [attr.aria-label]="label(day)" [title]="label(day)"
              (click)="toggle(day)"><i [class]="icon(day)" aria-hidden="true"></i></button>
          } @else {
            <span [class]="'cell ' + state(day)" role="img" [attr.aria-label]="label(day)" [title]="label(day)"><i [class]="icon(day)" aria-hidden="true"></i></span>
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
  /** De `habitGridWeeks`. */
  readonly weeks = input.required<string[][]>();
  /** Qué semanas son, para el lector de pantalla. */
  readonly heading = input.required<string>();
  readonly large = input(false);

  protected readonly weekDays = WEEK_DAYS;
  protected readonly color = computed(() => areaTone(this.habit().color) ?? 'var(--p-primary-color)');

  protected state(day: string): HabitDayState {
    return habitDayState(this.habit(), day, this.today());
  }

  protected canMark(day: string): boolean {
    return canMarkHabitDay(this.habit(), day, this.today());
  }

  protected icon(day: string): string {
    return STATE_ICONS[this.state(day)] ?? '';
  }

  protected busy(day: string): boolean {
    return this.store.busy().has(`${this.habit().id}:${day}`);
  }

  /** No se desactiva mientras guarda: un botón desactivado pierde el foco del teclado. */
  protected toggle(day: string): void {
    if (!this.busy(day)) void this.store.setDay(this.habit(), day, this.state(day) !== 'done');
  }

  protected label(day: string): string {
    const date = parseDay(day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${date}: ${STATE_LABELS[this.state(day)]}`;
  }
}
