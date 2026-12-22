import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { durationOptions } from '../../calendar/services/time-blocks';
import { PlanEntry, PlanStore } from '../store/plan.store';

/** Cambia la hora, la duración y el calendario de una tarea del plan (specs/planificacion-del-dia «Ajustar el plan»). */
@Component({
  selector: 'app-plan-entry-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DialogModule, FormsModule, InputTextModule, SelectModule],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input { width: 100%; min-width: 0; }
    :host ::ng-deep .p-select { width: 100%; }
    p { margin: 0; overflow-wrap: anywhere; }
    .hint { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
    .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog header="Cambiar en el plan" [visible]="visible()" (visibleChange)="visible.set($event)" (onHide)="closed.emit(taskId())"
      [modal]="true" [dismissableMask]="true" [draggable]="false" [style]="{ width: 'min(440px, calc(100vw - 2rem))' }">
      <form ngNoForm novalidate (submit)="$event.preventDefault(); save()">
        <p>{{ title() }}</p>
        <div class="row">
          <div>
            <label for="plan-time">Empieza</label>
            <input id="plan-time" type="time" pInputText [value]="time()" (input)="time.set($any($event.target).value)" />
          </div>
          <div>
            <label for="plan-duration">Duración</label>
            <p-select inputId="plan-duration" [options]="durations()" optionLabel="label" optionValue="value" appendTo="body"
              [ngModel]="minutes()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="minutes.set($event)" />
          </div>
        </div>
        @if (store.calendars().length > 0) {
          <div>
            <label for="plan-calendar">Calendario</label>
            <p-select inputId="plan-calendar" [options]="store.calendars()" optionLabel="name" optionValue="id" appendTo="body"
              [ngModel]="calendarId()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="calendarId.set($event)" />
          </div>
        }
        <p class="hint">Solo cambia este plan: la tarea y las demás se quedan como están.</p>
        <div class="buttons">
          <p-button type="button" label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" label="Cambiar" icon="pi pi-check" [disabled]="!time()" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class PlanEntryDialogComponent {
  protected readonly store = inject(PlanStore);

  /** Se ha cerrado: la página devuelve el foco a la tarea, que puede haber cambiado de sitio. */
  readonly closed = output<string>();
  readonly saved = output<string>();

  protected readonly visible = signal(false);
  protected readonly taskId = signal('');
  protected readonly title = signal('');
  protected readonly time = signal('');
  protected readonly minutes = signal(60);
  protected readonly calendarId = signal<string | null>(null);
  private readonly initialMinutes = signal(60);
  protected readonly durations = computed(() => durationOptions(this.initialMinutes()));

  open(entry: PlanEntry): void {
    this.taskId.set(entry.task.id);
    this.title.set(entry.task.title);
    this.time.set(entry.time);
    this.minutes.set(entry.minutes);
    this.initialMinutes.set(entry.minutes);
    this.calendarId.set(entry.calendarId);
    this.visible.set(true);
  }

  protected save(): void {
    if (!this.time()) return;
    this.store.adjust(this.taskId(), { time: this.time(), minutes: this.minutes(), calendarId: this.calendarId() });
    this.visible.set(false);
    this.saved.emit(this.taskId());
  }
}
