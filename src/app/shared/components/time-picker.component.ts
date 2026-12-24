import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, afterRenderEffect, computed, inject, input, linkedSignal, model, output, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Select, SelectModule } from 'primeng/select';

const QUARTERS = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`);
/** Donde se abre la lista si no hay hora elegida. */
const MORNING = '09:00';

/**
 * Selector de hora de toda la app: una lista de cuartos de hora en la que también se puede escribir
 * cualquier otra («9», «930», «9:07»). El valor es «HH:mm», o vacío mientras lo escrito no sea una hora.
 */
@Component({
  selector: 'app-time-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, SelectModule],
  styles: [`
    :host { display: block; min-width: 0; }
    :host ::ng-deep .p-select { width: 100%; }
    :host ::ng-deep input { min-width: 0; font-variant-numeric: tabular-nums; }
    /* PrimeNG da color de texto de ayuda a lo escrito que no está en la lista. */
    :host ::ng-deep input:enabled { color: var(--p-text-color); }
  `],
  template: `
    <p-select
      [options]="options()"
      [editable]="true"
      [inputId]="inputId()"
      [ariaLabel]="ariaLabel()"
      [size]="size()"
      [disabled]="disabled()"
      placeholder="hh:mm"
      appendTo="body"
      [ngModel]="text()"
      [ngModelOptions]="{ standalone: true }"
      (ngModelChange)="type($event)"
      (onFocus)="begin()"
      (onBlur)="blurred()"
      (onShow)="scrollToTime()"
      (click)="openFrom($event)"
    />
  `,
})
export class TimePickerComponent {
  /** Con él, el nombre lo da el <label> de fuera. */
  readonly inputId = input<string>();
  readonly ariaLabel = input<string>();
  readonly size = input<'small' | 'large'>();
  readonly disabled = input(false);
  readonly value = model('');
  /** Al salir del campo o elegir en la lista con otra hora, no a cada tecla. */
  readonly committed = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly select = viewChild.required(Select);
  /** La hora que había al empezar a cambiarla, o null si no se está cambiando. */
  private before: string | null = null;
  /** Lo último ha sido escribir, no moverse por la lista. */
  private typing = false;

  protected readonly options = computed(() => {
    const value = this.value();
    return !value || QUARTERS.includes(value) ? QUARTERS : [...QUARTERS, value].sort();
  });

  /** Lo escrito, tal cual mientras signifique la hora elegida. */
  protected readonly text = linkedSignal<string, string>({
    source: this.value,
    computation: (value, previous) => (previous && parseTime(previous.value) === value ? previous.value : value),
  });

  constructor() {
    // En cuanto se cierra la lista; (onHide) espera a que acabe la animación.
    afterRenderEffect(() => {
      if (!this.select().overlayVisible()) untracked(() => this.commit());
    });
    afterNextRender(() => {
      // En el móvil bastan los números: «930» son las 9:30.
      this.field()?.setAttribute('inputmode', 'numeric');
      // En captura, para ir antes que PrimeNG.
      this.host.nativeElement.addEventListener('keydown', (event) => this.beforeKey(event), { capture: true });
    });
  }

  focus(): void {
    this.field()?.focus();
  }

  /** Elegir en la lista devuelve el foco al campo: no es otro comienzo. */
  protected begin(): void {
    this.before ??= this.value();
  }

  protected type(text: string | null): void {
    this.begin();
    this.text.set(text ?? '');
    this.value.set(parseTime(text ?? ''));
    this.typing = true;
    // Después de que PrimeNG resalte la suya.
    setTimeout(() => this.highlightTyped());
  }

  private beforeKey(event: KeyboardEvent): void {
    if (event.code === 'ArrowDown' || event.code === 'ArrowUp') this.typing = false;
    if (event.code === 'Tab') this.highlightTyped();
    if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return;
    if (this.select().overlayVisible()) {
      this.highlightTyped();
      return;
    }
    // Con la lista cerrada, Intro confirma la hora y envía el formulario en vez de abrirla.
    event.stopPropagation();
    this.commit();
  }

  /** Tab e Intro eligen lo resaltado, y PrimeNG resalta la primera hora si no encuentra lo escrito. */
  private highlightTyped(): void {
    if (!this.typing) return;
    this.select().focusedOptionIndex.set(this.options().indexOf(this.value()));
    this.select().scrollInView();
  }

  protected blurred(): void {
    // Con la lista abierta se está eligiendo en ella: se decide al cerrarse.
    if (!this.select().overlayVisible()) this.commit();
  }

  protected commit(): void {
    const before = this.before;
    if (before === null) return;
    // Lo que no es una hora vuelve a la que había; vaciar el campo sí vale.
    if (!this.value() && this.text().trim()) this.value.set(before);
    this.text.set(this.value());
    this.before = null;
    if (this.value() !== before) this.committed.emit(this.value());
  }

  /** PrimeNG solo abre la lista desde la flecha. */
  protected openFrom(event: Event): void {
    if (event.target === this.field() && !this.disabled() && !this.select().overlayVisible()) this.select().show();
  }

  protected scrollToTime(): void {
    const index = this.options().indexOf(this.value() || MORNING);
    const list = document.getElementById(`${this.select().$id()}_list`);
    list?.querySelectorAll('li')[index]?.scrollIntoView?.({ block: 'center' });
  }

  private field(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector('input');
  }
}

/** «9», «930», «9.30», «09:30» → «HH:mm»; vacío si no es una hora. */
export function parseTime(text: string): string {
  const match = /^(\d{1,2})(?:[:.h]?(\d{2}))?[:.h]?$/i.exec(text.trim());
  const [hours, minutes] = [Number(match?.[1]), Number(match?.[2] ?? 0)];
  return match && hours < 24 && minutes < 60 ? `${pad(hours)}:${pad(minutes)}` : '';
}

function pad(n: number): string {
  return `${n}`.padStart(2, '0');
}
