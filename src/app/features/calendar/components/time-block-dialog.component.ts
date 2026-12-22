import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, debounceTime, firstValueFrom, map, of, switchMap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { todayIso } from '../../../core/models';
import { NotificationService } from '../../../core/services/notification.service';
import { formatDateTime } from '../../../core/utils/dates';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { AreasStore } from '../../areas/store/areas.store';
import { TimeBlock } from '../services/calendar.models';
import { CalendarService } from '../services/calendar.service';
import { durationOptions, nextHalfHour, overlapping, proposedCalendar, rememberCalendar, toInputs, toRange } from '../services/time-blocks';
import { CalendarStore } from '../store/calendar.store';

type MovedBlock = Pick<TimeBlock, 'eventId' | 'calendarName' | 'start' | 'end'>;

/**
 * Reservar tiempo para una tarea o mover un bloque ya reservado (specs/bloques-de-tiempo). Se abre
 * con {@link openReserve} u {@link openMove}, desde el detalle de la tarea y desde «Calendario».
 */
@Component({
  selector: 'app-time-block-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DialogModule, FormsModule, InputTextModule, SelectModule],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input { width: 100%; min-width: 0; }
    :host ::ng-deep .p-select { width: 100%; }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); gap: 0.75rem; }
    .task { margin: 0; font-size: var(--synap-text-sm); overflow-wrap: anywhere; }
    .muted { color: var(--p-text-muted-color); }
    .notice, .error { margin: 0; font-size: var(--synap-text-xs); overflow-wrap: anywhere; }
    .error { color: var(--synap-overdue); }
    .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog
      [header]="moving() ? 'Mover tiempo reservado' : 'Reservar tiempo'"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [dismissableMask]="true"
      [style]="{ width: 'min(440px, calc(100vw - 2rem))' }"
      [draggable]="false"
    >
      <form ngNoForm novalidate (submit)="$event.preventDefault(); save()">
        <p class="task">{{ title() }}@if (moving(); as block) { <span class="muted"> · {{ block.calendarName }}</span> }</p>

        @if (!moving()) {
          <div>
            <label for="block-calendar">Calendario</label>
            <p-select inputId="block-calendar" [options]="calendars()" optionLabel="name" optionValue="id" appendTo="body"
              [ngModel]="calendarId()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="calendarId.set($event)" />
          </div>
        }
        <div class="row">
          <div>
            <label for="block-day">Día</label>
            <input id="block-day" type="date" pInputText [min]="today" [value]="day()" (input)="day.set($any($event.target).value)" />
          </div>
          <div>
            <label for="block-time">Empieza</label>
            <input id="block-time" type="time" pInputText [value]="time()" (input)="time.set($any($event.target).value)" />
          </div>
          <div>
            <label for="block-duration">Duración</label>
            <p-select inputId="block-duration" [options]="durations()" optionLabel="label" optionValue="value" appendTo="body"
              [ngModel]="minutes()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="minutes.set($event)" />
          </div>
        </div>

        @if (overlaps().length > 0) {
          <p class="notice" role="status"><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> Coincide con {{ overlapText() }}.</p>
        }
        @if (error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }

        <div class="buttons">
          <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" [label]="moving() ? 'Mover' : 'Reservar'" icon="pi pi-check" [loading]="saving()" [disabled]="!range() || (!moving() && !calendarId())" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class TimeBlockDialogComponent {
  private readonly service = inject(CalendarService);
  private readonly store = inject(CalendarStore);
  private readonly areas = inject(AreasStore);
  private readonly notifications = inject(NotificationService);

  /** Hay que releer los bloques: se guardó, o falló al mover y la copia puede haber cambiado. */
  readonly changed = output<void>();

  protected readonly today = todayIso();
  protected readonly visible = signal(false);
  protected readonly title = signal('');
  protected readonly moving = signal<MovedBlock | null>(null);
  protected readonly calendarId = signal<string | null>(null);
  protected readonly day = signal('');
  protected readonly time = signal('');
  protected readonly minutes = signal(60);
  protected readonly durations = signal(durationOptions(60));
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly overlaps = signal<string[]>([]);

  private taskId = '';
  /** Se conserva al reintentar: repetir la reserva con el mismo id no la duplica. */
  private reservationId = '';

  protected readonly calendars = computed(() => this.store.calendars().filter((c) => c.enabled));
  protected readonly range = computed(() => toRange(this.day(), this.time(), this.minutes()));
  protected readonly overlapText = computed(() => {
    const [first, ...rest] = this.overlaps();
    return rest.length === 0 ? `«${first}»` : `«${first}» y ${rest.length} más`;
  });

  constructor() {
    toObservable(computed(() => (this.visible() ? this.range() : null)))
      .pipe(
        debounceTime(250),
        switchMap((range) =>
          range
            ? this.service.listEvents(range.start, range.end).pipe(
                map((res) => overlapping(res.value?.events ?? [], range, this.moving()?.eventId ?? null)),
                // Es solo un aviso: si la consulta falla, no se muestra.
                catchError(() => of([])),
              )
            : of([]),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((titles) => this.overlaps.set(titles));
  }

  openReserve(taskId: string, title: string, areaId: string, estimatedMinutes: number | null = null): void {
    this.taskId = taskId;
    this.reservationId = crypto.randomUUID();
    this.moving.set(null);
    this.calendarId.set(proposedCalendar(this.calendars(), this.areas.rootIdOf(areaId)));
    this.show(title, nextHalfHour(new Date()), estimatedMinutes ?? 60);
  }

  openMove(block: MovedBlock, title: string): void {
    this.moving.set(block);
    // Un evento sin fin se trata como de una hora, igual que se pinta en el calendario.
    this.show(title, toInputs(block.start), Math.round((Date.parse(block.end) - Date.parse(block.start)) / 60_000) || 60);
  }

  private show(title: string, { day, time }: { day: string; time: string }, minutes: number): void {
    this.title.set(title);
    this.day.set(day);
    this.time.set(time);
    this.minutes.set(minutes);
    this.durations.set(durationOptions(minutes));
    this.error.set(null);
    this.overlaps.set([]);
    this.visible.set(true);
  }

  protected async save(): Promise<void> {
    const range = this.range();
    const moving = this.moving();
    const calendarId = this.calendarId();
    if (!range || this.saving() || (!moving && !calendarId)) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const block = await firstValueFrom(
        moving
          ? this.service.moveBlock(moving.eventId, range.start, range.end)
          : this.service.reserveBlock(this.taskId, {
              id: this.reservationId,
              calendarId: calendarId!,
              startUtc: range.start.toISOString(),
              endUtc: range.end.toISOString(),
            }),
      );
      if (!moving) rememberCalendar(calendarId!);
      // La hora que devuelve el servidor: al repetir una reserva es la del bloque que ya existía.
      this.notifications.success(moving ? 'Tiempo movido' : 'Tiempo reservado', formatDateTime(block.start));
      this.visible.set(false);
      this.changed.emit();
    } catch (err) {
      this.error.set(apiErrorMessage(err, 'No se pudo contactar con el servidor. Inténtalo de nuevo.'));
      if (moving) this.changed.emit();
    } finally {
      this.saving.set(false);
    }
  }
}
