import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxModule } from 'primeng/checkbox';
import { readPlanOnCreate, savePlanOnCreate } from '../../../core/utils/plan-preferences';
import { CalendarStore } from '../store/calendar.store';

/**
 * «Planificar al crear» en los formularios de tareas (specs/tareas «Ofrecer planificar al crear»).
 * Solo se ve con fecha límite, duración y algún calendario activo. Quien lo usa mira
 * {@link active} al crear y abre después el diálogo de reservar.
 */
@Component({
  selector: 'app-plan-on-create',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CheckboxModule, FormsModule],
  styles: [`
    label { display: inline-flex; align-items: center; gap: 0.5rem; font-size: var(--synap-text-sm); cursor: pointer; }
  `],
  template: `
    @if (available()) {
      <label>
        <p-checkbox [binary]="true" [ngModel]="checked()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set($event)" />
        Planificar al crear
      </label>
    }
  `,
})
export class PlanOnCreateComponent {
  readonly dueDate = input<string | null>(null);
  readonly estimatedMinutes = input<number | null>(null);

  private readonly calendars = inject(CalendarStore);
  private readonly complete = computed(() => !!this.dueDate() && !!this.estimatedMinutes());

  protected readonly checked = signal(readPlanOnCreate());
  protected readonly available = computed(() => this.complete() && this.calendars.calendars().some((c) => c.enabled));
  readonly active = computed(() => this.available() && this.checked());

  constructor() {
    effect(() => {
      if (this.complete() && untracked(this.calendars.calendars).length === 0) void this.calendars.loadCalendars();
    });
  }

  protected set(checked: boolean): void {
    this.checked.set(checked);
    savePlanOnCreate(checked);
  }
}
