import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { Habit, areaIconClass, areaTone, habitFrequencyLabel, habitGridWeeks, habitTimeLabel } from '../../../core/models';
import { HabitsStore } from '../store/habits.store';
import { HabitGridComponent } from './habit-grid.component';

/**
 * La tarjeta de un hábito activo (specs/habitos «[FRONT] Marcar hoy desde la tarjeta»): marcar hoy,
 * la semana en curso, sus cifras y, plegadas, las semanas anteriores.
 */
@Component({
  selector: 'app-habit-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, HabitGridComponent, MenuModule],
  styles: [`
    :host { display: block; min-width: 0; }
    .card {
      display: flex; flex-direction: column; gap: 0.9rem; padding: 0.9rem;
      border: 1px solid var(--p-content-border-color); border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
    }
    .head { display: flex; align-items: center; gap: 0.6rem; }
    .head i.icon { font-size: var(--synap-text-lg); }
    .name { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
    .freq { font-size: var(--synap-text-xs); font-weight: 400; color: var(--p-text-muted-color); }
    .today ::ng-deep .p-button { width: 100%; }
    .rest, .no-data { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .stats { display: flex; gap: 1.25rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .stats strong { display: block; font-size: var(--synap-text-lg); color: var(--p-text-color); }
    summary { width: fit-content; cursor: pointer; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    details app-habit-grid { margin-top: 0.6rem; }
  `],
  template: `
    <article class="card" [attr.aria-label]="habit().name">
      <div class="head">
        <i class="icon {{ icon() }}" [style.color]="color()" aria-hidden="true"></i>
        <div class="name">
          {{ habit().name }}
          <div class="freq">{{ frequency() }}</div>
        </div>
        <p-button icon="pi pi-ellipsis-v" size="small" severity="secondary" [text]="true" [rounded]="true"
          [ariaLabel]="'Acciones de ' + habit().name" (onClick)="menu.toggle($event)" />
      </div>

      @if (habit().scheduledToday) {
        <p-button class="today" [label]="habit().doneToday ? 'Cumplido hoy' : 'Marcar hoy'" [icon]="habit().doneToday ? 'pi pi-check-circle' : 'pi pi-circle'"
          [outlined]="habit().doneToday" [ariaLabel]="habit().doneToday ? 'Cumplido hoy, desmarcar' : 'Marcar hoy'" (onClick)="toggleToday()" />
      } @else {
        <p class="rest">Hoy no toca.</p>
      }

      <app-habit-grid heading="Esta semana" [habit]="habit()" [today]="today()" [weeks]="week()" [large]="true" />

      @if (habit().completionRate === null) {
        <p class="no-data">Aún no hay datos: tu racha empieza el primer día que cumplas.</p>
      } @else {
        <div class="stats">
          <span><strong>{{ habit().currentStreak }}</strong>racha</span>
          <span><strong>{{ habit().bestStreak }}</strong>mejor racha</span>
          <span><strong>{{ habit().completionRate }}&nbsp;%</strong>últimos 30 días</span>
        </div>
      }

      @if (history().length) {
        <details>
          <summary>Historial</summary>
          <app-habit-grid heading="Semanas anteriores" [habit]="habit()" [today]="today()" [weeks]="history()" />
        </details>
      }
    </article>
    <p-menu #menu [model]="menuItems()" [popup]="true" appendTo="body" />
  `,
})
export class HabitCardComponent {
  private readonly store = inject(HabitsStore);

  readonly habit = input.required<Habit>();
  readonly today = input.required<string>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  private readonly weeks = computed(() => habitGridWeeks(this.today(), this.habit().createdOn));
  protected readonly week = computed(() => this.weeks().slice(-1));
  protected readonly history = computed(() => this.weeks().slice(0, -1));

  protected readonly icon = computed(() => (this.habit().icon ? areaIconClass(this.habit().icon) : 'pi pi-check-circle'));
  protected readonly color = computed(() => areaTone(this.habit().color));
  protected readonly frequency = computed(() => [habitFrequencyLabel(this.habit()), habitTimeLabel(this.habit())].filter(Boolean).join(' · '));

  protected readonly menuItems = computed<MenuItem[]>(() => {
    const disabled = this.store.busy().has(this.habit().id);
    return [
      { label: 'Editar', icon: 'pi pi-pencil', command: () => this.edit.emit() },
      { label: 'Archivar', icon: 'pi pi-inbox', disabled, command: () => void this.store.archive(this.habit()) },
      { label: 'Borrar', icon: 'pi pi-trash', disabled, command: () => this.remove.emit() },
    ];
  });

  /** No se desactiva mientras guarda: un botón desactivado pierde el foco del teclado. */
  protected toggleToday(): void {
    if (this.store.busy().has(`${this.habit().id}:${this.today()}`)) return;
    void this.store.setDay(this.habit(), this.today(), !this.habit().doneToday);
  }
}
