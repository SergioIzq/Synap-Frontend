import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerModule } from 'primeng/datepicker';
import { dateToIso } from '../../core/models';

/**
 * Selector de fecha de toda la app: el calendario de PrimeNG con días «yyyy-MM-dd», o vacío. Se puede
 * escribir «14/01/2027»; en una pantalla táctil se elige en el calendario, sin abrir el teclado.
 */
@Component({
  selector: 'app-date-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePickerModule, FormsModule],
  styles: [`
    :host { display: block; min-width: 0; }
    :host(.overdue) ::ng-deep input { color: var(--synap-overdue); font-weight: 600; }
  `],
  template: `
    <p-datepicker
      [inputId]="inputId()"
      [ariaLabel]="ariaLabel()"
      [size]="size()"
      [fluid]="true"
      dateFormat="dd/mm/yy"
      placeholder="dd/mm/aaaa"
      [firstDayOfWeek]="1"
      [minDate]="minDate()"
      [maxDate]="maxDate()"
      [keepInvalid]="!!min() || !!max()"
      [showIcon]="true"
      iconDisplay="input"
      [showButtonBar]="true"
      [readonlyInput]="touch"
      appendTo="body"
      [ngModel]="date()"
      [ngModelOptions]="{ standalone: true }"
      (ngModelChange)="pick($event)"
    />
  `,
})
export class DatePickerComponent {
  /** Con él, el nombre lo da el <label> de fuera. */
  readonly inputId = input<string>();
  readonly ariaLabel = input<string>();
  readonly size = input<'small' | 'large'>();
  /** Los días de fuera no se pueden pulsar; escritos sí se aceptan, y decide quien lo usa. */
  readonly min = input<string>();
  readonly max = input<string>();
  readonly value = model('');

  protected readonly touch = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  protected readonly minDate = computed(() => toDate(this.min()));
  protected readonly maxDate = computed(() => toDate(this.max()));

  /** Conserva el mismo Date mientras sea el mismo día: con otro, PrimeNG reescribe el texto a medio escribir. */
  protected readonly date = linkedSignal<string, Date | null>({
    source: this.value,
    computation: (value, previous) => (previous && toIso(previous.value) === value ? previous.value : toDate(value)),
  });

  /** Un texto que aún no es una fecha llega como null o como texto. */
  protected pick(picked: unknown): void {
    const date = picked instanceof Date ? picked : null;
    this.date.set(date);
    this.value.set(toIso(date));
  }
}

function toDate(iso: string | undefined): Date | null {
  return iso ? new Date(`${iso}T00:00`) : null;
}

function toIso(date: Date | null): string {
  return date ? dateToIso(date) : '';
}
