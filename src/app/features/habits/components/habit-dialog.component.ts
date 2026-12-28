import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, model, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button, ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { AREA_COLORS, AREA_ICONS, Habit, WEEK_DAYS, areaIconClass } from '../../../core/models';
import { TimePickerComponent } from '../../../shared/components/time-picker.component';
import { durationOptions } from '../../calendar/services/time-blocks';
import { HabitsStore } from '../store/habits.store';

export const MAX_HABIT_NAME = 100;
const DEFAULT_MINUTES = 60;

/**
 * Crear o editar un hábito (specs/habitos «Crear y editar un hábito»): nombre, días de la semana
 * con atajo «Todos los días», hora opcional, color e icono de la misma paleta que los elementos.
 */
@Component({
  selector: 'app-habit-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DialogModule, FormsModule, InputTextModule, SelectModule, TimePickerComponent],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label, .label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input[pInputText] { width: 100%; }
    .days, .swatches, .icons { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .day {
      width: 2.2rem; height: 2.2rem; border-radius: 50%;
      border: 1px solid var(--p-content-border-color); background: none; cursor: pointer;
      font: inherit; font-weight: 600; color: var(--p-text-color);
    }
    .day.active { background: var(--p-primary-color); border-color: var(--p-primary-color); color: var(--p-primary-contrast-color); }
    .all { margin-top: 0.4rem; }
    .time { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); gap: 0.75rem; }
    .time ::ng-deep .p-select { width: 100%; }
    .swatch, .icon-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 1.9rem; height: 1.9rem; border: 2px solid transparent; border-radius: 50%;
      background: none; cursor: pointer; padding: 0; color: var(--p-text-color);
    }
    .swatch span { width: 1.25rem; height: 1.25rem; border-radius: 50%; display: block; }
    .swatch.none span { border: 1px dashed var(--p-text-muted-color); }
    .swatch.active, .icon-btn.active { border-color: var(--p-primary-color); }
    .icon-btn { border-radius: 8px; }
    .error { margin: 0; font-size: var(--synap-text-xs); color: var(--synap-overdue); }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog
      [header]="editing() ? 'Editar hábito' : 'Nuevo hábito'"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [dismissableMask]="true"
      [style]="{ width: 'min(460px, calc(100vw - 2rem))' }"
      [draggable]="false"
    >
      <form (submit)="$event.preventDefault(); save()">
        <div>
          <label for="habit-name">Nombre</label>
          <input id="habit-name" pInputText [value]="name()" (input)="name.set($any($event.target).value)"
            [attr.maxlength]="maxName" placeholder="Ej.: Leer, Gimnasio, Meditar" autocomplete="off" />
        </div>

        <div>
          <span class="label" id="habit-days">Días</span>
          <div class="days" role="group" aria-labelledby="habit-days">
            @for (d of weekDays; track d.value) {
              <button type="button" class="day" [class.active]="days().has(d.value)" [attr.aria-pressed]="days().has(d.value)"
                [attr.aria-label]="d.label" [title]="d.label" (click)="toggleDay(d.value)">{{ d.short }}</button>
            }
          </div>
          <p-button class="all" label="Todos los días" size="small" [text]="true" (onClick)="allDays()" />
        </div>

        @if (timed()) {
          <div>
            <div class="time">
              <div>
                <label for="habit-time">Empieza</label>
                <app-time-picker inputId="habit-time" [(value)]="startTime" />
              </div>
              <div>
                <label for="habit-duration">Duración</label>
                <p-select inputId="habit-duration" [options]="durations()" optionLabel="label" optionValue="value" appendTo="body"
                  [ngModel]="minutes()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="minutes.set($event)" />
              </div>
            </div>
            <p-button class="all" label="Quitar la hora" icon="pi pi-times" size="small" severity="secondary" [text]="true" (onClick)="setTimed(false)" />
          </div>
        } @else {
          <div>
            <span class="label">Hora</span>
            <p-button #addTime label="Añadir hora" icon="pi pi-clock" size="small" severity="secondary" [outlined]="true" (onClick)="setTimed(true)" />
          </div>
        }

        <div>
          <span class="label">Color</span>
          <div class="swatches" role="radiogroup" aria-label="Color">
            <button type="button" class="swatch none" [class.active]="!color()" (click)="color.set(null)" role="radio" [attr.aria-checked]="!color()" aria-label="Sin color" title="Sin color"><span></span></button>
            @for (c of colors; track c.key) {
              <button type="button" class="swatch" [class.active]="color() === c.key" (click)="color.set(c.key)" role="radio" [attr.aria-checked]="color() === c.key" [attr.aria-label]="c.label" [title]="c.label">
                <span [style.background]="'light-dark(' + c.light + ', ' + c.dark + ')'"></span>
              </button>
            }
          </div>
        </div>

        <div>
          <span class="label">Icono</span>
          <div class="icons" role="radiogroup" aria-label="Icono">
            <button type="button" class="icon-btn" [class.active]="!icon()" (click)="icon.set(null)" role="radio" [attr.aria-checked]="!icon()" aria-label="Sin icono" title="Sin icono"><i class="pi pi-circle"></i></button>
            @for (i of icons; track i) {
              <button type="button" class="icon-btn" [class.active]="icon() === i" (click)="icon.set(i)" role="radio" [attr.aria-checked]="icon() === i" [attr.aria-label]="i">
                <i [class]="iconClass(i)"></i>
              </button>
            }
          </div>
        </div>

        @if (error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }

        <div class="buttons">
          <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" [label]="editing() ? 'Guardar' : 'Crear'" [loading]="saving()" [disabled]="!valid()" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class HabitDialogComponent {
  private readonly store = inject(HabitsStore);

  readonly visible = model(false);

  protected readonly editing = signal<Habit | null>(null);
  protected readonly name = signal('');
  protected readonly days = signal<ReadonlySet<number>>(new Set(WEEK_DAYS.map((d) => d.value)));
  protected readonly color = signal<string | null>(null);
  protected readonly icon = signal<string | null>(null);
  protected readonly timed = signal(false);
  /** «HH:mm», o vacío mientras no se elija. */
  protected readonly startTime = signal('');
  protected readonly minutes = signal(DEFAULT_MINUTES);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly valid = computed(() => this.name().trim().length > 0 && this.days().size > 0 && (!this.timed() || !!this.startTime()));
  protected readonly durations = computed(() => durationOptions(this.editing()?.durationMinutes ?? DEFAULT_MINUTES));

  private readonly timeInput = viewChild(TimePickerComponent);
  private readonly addTime = viewChild<Button, ElementRef<HTMLElement>>('addTime', { read: ElementRef });

  protected readonly maxName = MAX_HABIT_NAME;
  protected readonly weekDays = WEEK_DAYS;
  protected readonly colors = Object.entries(AREA_COLORS).map(([key, value]) => ({ key, ...value }));
  protected readonly icons = AREA_ICONS;

  /** Abre el diálogo vacío o con los datos del hábito a editar. */
  open(habit: Habit | null = null): void {
    this.editing.set(habit);
    this.name.set(habit?.name ?? '');
    this.days.set(new Set(habit?.days ?? WEEK_DAYS.map((d) => d.value)));
    this.color.set(habit?.color ?? null);
    this.icon.set(habit?.icon ?? null);
    this.timed.set(!!habit?.startTime);
    this.startTime.set(habit?.startTime ?? '');
    this.minutes.set(habit?.durationMinutes ?? DEFAULT_MINUTES);
    this.error.set(null);
    this.visible.set(true);
  }

  protected toggleDay(day: number): void {
    this.days.update((days) => {
      const next = new Set(days);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  protected allDays(): void {
    this.days.set(new Set(WEEK_DAYS.map((d) => d.value)));
  }

  /** El botón pulsado desaparece: el foco pasa a lo que ocupa su sitio. */
  protected setTimed(timed: boolean): void {
    this.timed.set(timed);
    setTimeout(() => (timed ? this.timeInput()?.focus() : this.addTime()?.nativeElement.querySelector('button')?.focus()));
  }

  protected iconClass(icon: string): string {
    return areaIconClass(icon);
  }

  protected async save(): Promise<void> {
    if (!this.valid()) return;
    const input = {
      name: this.name().trim(),
      icon: this.icon(),
      color: this.color(),
      // Los 7 días se guardan como «diario».
      days: this.days().size === 7 ? null : [...this.days()].sort(),
      startTime: this.timed() ? this.startTime() : null,
      durationMinutes: this.timed() ? this.minutes() : null,
    };
    this.saving.set(true);
    this.error.set(null);
    try {
      const habit = this.editing();
      if (habit) await this.store.update(habit.id, input);
      else await this.store.create(input);
      this.visible.set(false);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'No se pudo guardar el hábito.');
    } finally {
      this.saving.set(false);
    }
  }
}
