import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { AreaOption, areaTone, areaIconClass } from '../../../core/models';

/**
 * Selector de un elemento con búsqueda por nombre o ruta (specs/knowledge-vault «Elegir el elemento
 * de una nota»). Cada opción muestra su ruta para distinguir homónimos («Web» de ACME y de Globex).
 * Lo usan el compositor y el detalle de nota y los diálogos de mover.
 */
@Component({
  selector: 'app-area-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, SelectModule],
  styles: [`
    :host { display: block; min-width: 0; }
    :host ::ng-deep .p-select { width: 100%; }

    .option { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
    .option i { flex-shrink: 0; font-size: var(--synap-text-sm); }
    .text { display: flex; flex-direction: column; min-width: 0; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .path { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `],
  template: `
    <p-select
      [options]="options()"
      [ngModel]="value()"
      (ngModelChange)="value.set($event ?? null)"
      optionLabel="pathLabel"
      optionValue="id"
      [filter]="true"
      filterBy="pathLabel"
      [showClear]="clearable()"
      [placeholder]="placeholder()"
      [size]="size()"
      [disabled]="disabled()"
      emptyMessage="No tienes elementos"
      emptyFilterMessage="Ningún elemento coincide"
      appendTo="body"
      [ariaLabel]="ariaLabel()"
    >
      <ng-template #selectedItem let-option>
        @if (option) {
          <span class="option">
            <i [class]="icon(option)" [style.color]="color(option)"></i>
            <span class="name">{{ option.pathLabel }}</span>
          </span>
        }
      </ng-template>
      <ng-template #item let-option>
        <span class="option" [style.padding-left.rem]="option.depth * 0.6">
          <i [class]="icon(option)" [style.color]="color(option)"></i>
          <span class="text">
            <span class="name">{{ option.name }}</span>
            @if (option.depth > 0) {
              <span class="path">{{ option.pathLabel }}</span>
            }
          </span>
        </span>
      </ng-template>
    </p-select>
  `,
})
export class AreaPickerComponent {
  readonly options = input.required<AreaOption[]>();
  /** Id del elemento elegido; null es «sin elemento». */
  readonly value = model<string | null>(null);
  readonly placeholder = input('Sin elemento');
  readonly clearable = input(true);
  readonly disabled = input(false);
  readonly size = input<'small' | 'large' | undefined>(undefined);
  readonly ariaLabel = input('Elemento');

  protected icon(option: AreaOption): string {
    return areaIconClass(option.icon);
  }

  protected color(option: AreaOption): string | null {
    return areaTone(option.color);
  }
}
