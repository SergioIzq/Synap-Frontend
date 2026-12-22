import { ChangeDetectionStrategy, Component, computed, effect, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { RecurrenceKind, WEEKDAYS, recurrenceFor, recurrenceKind } from '../../core/models';

/**
 * Selector de repetición de una tarea (specs/tareas «[FRONT] Elegir y ver la repetición de una
 * tarea», tareas-recurrentes D5). Produce el mismo texto que guarda la API («daily», «weekly:0»,
 * «monthly:15»). Es nuevo en lugar de extraer el de recordatorios: aquel es una lista plana de
 * todas las reglas, y aquí se elige el tipo y el día se propone desde la fecha límite.
 *
 * Sin fecha límite queda desactivado, y quitar la fecha quita la repetición.
 */
@Component({
  selector: 'app-recurrence-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, SelectModule],
  styles: [`
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
    .hint { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
  `],
  template: `
    <p-select
      [options]="kinds"
      optionLabel="label"
      optionValue="value"
      size="small"
      [disabled]="!dueDate()"
      [ngModel]="kind()"
      (ngModelChange)="setKind($event)"
      ariaLabel="Repetición"
    />
    @if (kind() === 'weekly') {
      <p-select
        [options]="weekdays"
        optionLabel="label"
        optionValue="value"
        size="small"
        [ngModel]="value()"
        (ngModelChange)="value.set($event)"
        ariaLabel="Día de la semana"
      />
    } @else if (kind() === 'monthly') {
      <p-select
        [options]="monthDays"
        optionLabel="label"
        optionValue="value"
        size="small"
        [ngModel]="value()"
        (ngModelChange)="value.set($event)"
        ariaLabel="Día del mes"
      />
    }
    @if (!dueDate()) {
      <span class="hint">Pon una fecha límite para que se repita</span>
    }
  `,
})
export class RecurrencePickerComponent {
  /** La fecha límite «yyyy-MM-dd», o vacía si no hay. */
  readonly dueDate = input<string | null>(null);
  readonly value = model<string | null>(null);

  protected readonly kind = computed(() => recurrenceKind(this.value()));

  protected readonly kinds: { label: string; value: RecurrenceKind }[] = [
    { label: 'No se repite', value: 'none' },
    { label: 'Cada día', value: 'daily' },
    { label: 'Cada semana', value: 'weekly' },
    { label: 'Cada mes', value: 'monthly' },
  ];

  protected readonly weekdays = WEEKDAYS.map((day, index) => ({ label: `Los ${day}`, value: `weekly:${index}` }));
  protected readonly monthDays = Array.from({ length: 28 }, (_, i) => ({ label: `El día ${i + 1}`, value: `monthly:${i + 1}` }));

  constructor() {
    // Sin fecha no hay desde dónde calcular la siguiente: la repetición cae con ella.
    effect(() => {
      if (!this.dueDate() && this.value()) {
        this.value.set(null);
      }
    });
  }

  protected setKind(kind: RecurrenceKind): void {
    const due = this.dueDate();
    this.value.set(due ? recurrenceFor(kind, due) : null);
  }
}
