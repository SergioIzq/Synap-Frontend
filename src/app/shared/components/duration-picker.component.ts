import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ESTIMATE_OPTIONS, durationLabel } from '../../core/models';

/** Selector de la duración estimada de una tarea (specs/tareas «[FRONT] Elegir y ver la duración estimada»). */
@Component({
  selector: 'app-duration-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, SelectModule],
  styles: [`
    :host { display: inline-flex; }
    :host ::ng-deep .p-select { width: 100%; }
  `],
  template: `
    <p-select
      [options]="options()"
      optionLabel="label"
      optionValue="value"
      size="small"
      appendTo="body"
      [inputId]="inputId()"
      [ngModel]="value() ?? 0"
      [ngModelOptions]="{ standalone: true }"
      (ngModelChange)="value.set($event || null)"
      [ariaLabel]="inputId() ? undefined : 'Duración estimada'"
    />
  `,
})
export class DurationPickerComponent {
  /** Con él, el nombre lo da el <label> de fuera. */
  readonly inputId = input<string>();
  /** Minutos, o null sin estimar. */
  readonly value = model<number | null>(null);

  /** Las habituales, más la que ya tenga la tarea si es otra (la API admite cualquier múltiplo de 15). */
  protected readonly options = computed(() => {
    const minutes = [...new Set([...ESTIMATE_OPTIONS, ...(this.value() ? [this.value()!] : [])])].sort((a, b) => a - b);
    // 0 y no null: el selector trata null como «nada elegido» y no enseñaría el texto.
    return [{ value: 0, label: 'Sin estimar' }, ...minutes.map((value) => ({ value, label: durationLabel(value) }))];
  });
}
