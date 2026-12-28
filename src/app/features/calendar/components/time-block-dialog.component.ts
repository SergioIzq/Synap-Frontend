import { ChangeDetectionStrategy, Component, DestroyRef, WritableSignal, computed, inject, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, catchError, combineLatest, concat, debounceTime, firstValueFrom, map, of, switchMap, timeout } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { FirstSlot, PlanSlot, TodayCalendarState, formatDay, todayIso } from '../../../core/models';
import { HabitService } from '../../../core/services/api/habit.service';
import { PlanService } from '../../../core/services/api/plan.service';
import { NotificationService } from '../../../core/services/notification.service';
import { formatDateTime, parseApiDate } from '../../../core/utils/dates';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { readHours, readWeekends, saveWeekends } from '../../../core/utils/plan-preferences';
import { DatePickerComponent } from '../../../shared/components/date-picker.component';
import { TimePickerComponent } from '../../../shared/components/time-picker.component';
import { AreasStore } from '../../areas/store/areas.store';
import { calendarStaleNotice, clock } from '../../today/day-thread';
import { TimeBlock } from '../services/calendar.models';
import { CalendarService } from '../services/calendar.service';
import { BusyItem, TimeRange, durationOptions, nextHalfHour, overlapping, overlappingHabits, proposedCalendar, rememberCalendar, toInputs, toRange } from '../services/time-blocks';
import { CalendarStore } from '../store/calendar.store';

type MovedBlock = Pick<TimeBlock, 'eventId' | 'calendarName' | 'start' | 'end'>;

/** La tarea a la que se le reserva tiempo. */
export interface ReservedTask {
  id: string;
  title: string;
  areaId: string;
  estimatedMinutes?: number | null;
  dueDate?: string | null;
  /** Acaba de crearse: cerrar el diálogo es dejarlo para otro momento. */
  justCreated?: boolean;
}

/** Con qué coincide un rato y el hueco que hay al terminar, si se ha encontrado. */
interface Conflict {
  range: TimeRange;
  events: BusyItem[];
  next: PlanSlot | null;
}

/** Lo que se espera a una búsqueda o a la comprobación al reservar antes de seguir sin ella. */
const WAIT_MS = 6_000;
/** Menos que lo anterior: sin los hábitos a tiempo se avisa igualmente de los eventos. */
const HABITS_WAIT_MS = 3_000;

/**
 * Reservar tiempo para una tarea o mover un bloque ya reservado (specs/bloques-de-tiempo). Se abre
 * con {@link openReserve} u {@link openMove}, desde el detalle de la tarea, al crearla y desde «Calendario».
 * Propone el primer hueco libre y, si el rato elegido se pisa con otra actividad, ofrece el siguiente.
 */
@Component({
  selector: 'app-time-block-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, CheckboxModule, DatePickerComponent, DialogModule, FormsModule, SelectModule, TimePickerComponent],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    :host ::ng-deep .p-select { width: 100%; }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); gap: 0.75rem; }
    .task { margin: 0; font-size: var(--synap-text-sm); overflow-wrap: anywhere; }
    .muted { color: var(--p-text-muted-color); }
    .notice, .error { margin: 0; font-size: var(--synap-text-xs); overflow-wrap: anywhere; }
    .error { color: var(--synap-overdue); }
    .notice p { margin: 0 0 0.5rem; }
    .weekends { display: inline-flex; align-items: center; gap: 0.5rem; margin: 0.4rem 0 0; cursor: pointer; }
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
            <app-date-picker inputId="block-day" [min]="today" [value]="day()" (valueChange)="edit(day, $event)" />
          </div>
          <div>
            <label for="block-time">Empieza</label>
            <app-time-picker inputId="block-time" [value]="time()" (valueChange)="edit(time, $event)" />
          </div>
          <div>
            <label for="block-duration">Duración</label>
            <p-select inputId="block-duration" [options]="durations()" optionLabel="label" optionValue="value" appendTo="body"
              [ngModel]="minutes()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setMinutes($event)" />
          </div>
        </div>

        <div class="muted">
          <p class="notice">{{ hoursText() }}</p>
          @if (staleNotice(); as notice) {
            <p class="notice">{{ notice }}</p>
          }
          <label class="weekends">
            <p-checkbox [binary]="true" [ngModel]="weekends()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setWeekends($event)" />
            Incluir fines de semana
          </label>
        </div>

        <div role="status">
          @if (searching()) {
            <p class="notice muted">Buscando el primer hueco libre…</p>
          } @else if (noRoom(); as missing) {
            <div class="notice">
              <p><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ noRoomText() }}</p>
              @if (missing.slot; as slot) {
                <p-button [label]="'Usar el ' + slotDay(slot) + ', ' + slotTime(slot)" icon="pi pi-clock" size="small" severity="secondary" [outlined]="true" (onClick)="use(slot)" />
              }
            </div>
          } @else if (conflict(); as found) {
            <div class="notice overlap">
              <p><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> Coincide con {{ overlapText() }}.</p>
              @if (found.next; as slot) {
                @if (isLate(slot)) {
                  <p>El siguiente hueco es posterior a su fecha límite.</p>
                }
                <p-button [label]="nextLabel()" icon="pi pi-clock" size="small" severity="secondary" [outlined]="true" (onClick)="use(slot)" />
              }
            </div>
          }
        </div>
        @if (error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }

        <div class="buttons">
          <p-button [label]="justCreated() ? 'Ahora no' : 'Cancelar'" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" [label]="submitLabel()" icon="pi pi-check" [loading]="saving()" [disabled]="!range() || (!moving() && !calendarId())" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class TimeBlockDialogComponent {
  private readonly service = inject(CalendarService);
  private readonly plan = inject(PlanService);
  private readonly habits = inject(HabitService);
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
  protected readonly justCreated = signal(false);
  protected readonly dueDate = signal<string | null>(null);
  protected readonly weekends = signal(false);
  protected readonly hours = signal(readHours());
  protected readonly searching = signal(false);
  private readonly calendar = signal<TodayCalendarState | null>(null);
  /** La búsqueda que no dio ningún hueco a tiempo; con el posterior, si lo hay. */
  private readonly missing = signal<FirstSlot | null>(null);
  private readonly found = signal<Conflict | null>(null);

  private readonly timeInput = viewChild(TimePickerComponent);

  /** Cambia cada vez que se abre: lo que responda a una apertura anterior no cuenta. */
  private session = 0;
  /** El usuario ha elegido el día o la hora: ninguna propuesta los cambia ya. */
  private chosen = false;
  private search?: Subscription;
  private taskId = '';
  /** Se conserva al reintentar: repetir la reserva con el mismo id no la duplica. */
  private reservationId = '';

  protected readonly calendars = computed(() => this.store.calendars().filter((c) => c.enabled));
  protected readonly range = computed(() => toRange(this.day(), this.time(), this.minutes()));
  /** Solo mientras siga elegido el rato que se comprobó. */
  protected readonly conflict = computed(() => (this.found()?.range === this.range() ? this.found() : null));
  protected readonly noRoom = computed(() => (this.range() ? null : this.missing()));

  protected readonly overlapText = computed(() => {
    const [first, ...rest] = this.conflict()?.events ?? [];
    if (!first) return '';
    const [start, end] = [new Date(first.start), new Date(first.end)];
    const sameDay = start.toDateString() === end.toDateString();
    const when = sameDay ? `${clock(+start)} a ${clock(+end)}` : `${formatDateTime(first.start)} a ${formatDateTime(first.end)}`;
    return `«${first.title}» (${when})${rest.length > 0 ? ` y ${rest.length} más` : ''}`;
  });
  protected readonly nextLabel = computed(() => {
    const next = this.conflict()?.next;
    if (!next) return '';
    return toInputs(next.startUtc).day === this.day()
      ? `Mover a las ${this.slotTime(next)}`
      : `Mover al ${this.slotDay(next)}, ${this.slotTime(next)}`;
  });
  protected readonly submitLabel = computed(() => (this.moving() ? 'Mover' : 'Reservar') + (this.conflict() ? ' igualmente' : ''));
  protected readonly noRoomText = computed(() => {
    const due = this.dueDate();
    return due && this.missing()?.slot
      ? `No hay ningún hueco hasta su fecha límite (${dayLabel(new Date(`${due}T00:00`))}).`
      : 'No hay ningún hueco libre en los próximos 60 días.';
  });
  protected readonly hoursText = computed(() => {
    const { from, to, hasBreak, breakFrom, breakTo } = this.hours();
    return `Los huecos se buscan de ${from} a ${to}${hasBreak ? `, con pausa de ${breakFrom} a ${breakTo}` : ''}.`;
  });
  protected readonly staleNotice = computed(() => calendarStaleNotice(this.calendar()));

  constructor() {
    // Con los fines de semana cambia también el hueco siguiente, aunque el rato sea el mismo.
    toObservable(computed(() => ({ range: this.visible() ? this.range() : null, weekends: this.weekends() })))
      .pipe(
        debounceTime(250),
        switchMap(({ range }) =>
          range
            ? this.busyAt(range).pipe(
                switchMap((events) => this.withNext(range, events)),
                // Es solo un aviso: si la consulta falla, no se muestra.
                catchError(() => of(null)),
              )
            : of(null),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((found) => this.found.set(found));
    inject(DestroyRef).onDestroy(() => this.search?.unsubscribe());
  }

  openReserve({ id, title, areaId, estimatedMinutes, dueDate, justCreated }: ReservedTask): void {
    this.taskId = id;
    this.reservationId = crypto.randomUUID();
    this.moving.set(null);
    this.calendarId.set(proposedCalendar(this.calendars(), this.areas.rootIdOf(areaId)));
    this.show(title, { day: todayIso(), time: '' }, estimatedMinutes ?? 60);
    this.justCreated.set(!!justCreated);
    this.dueDate.set(dueDate ?? null);
    this.propose();
  }

  /** La fecha límite puede llegar después: solo sirve para decir si el siguiente hueco se pasa de ella. */
  openMove(block: MovedBlock, title: string, dueDate: string | null | Promise<string | null> = null): void {
    this.moving.set(block);
    // Un evento sin fin se trata como de una hora, igual que se pinta en el calendario.
    this.show(title, toInputs(block.start), Math.round((Date.parse(block.end) - Date.parse(block.start)) / 60_000) || 60);
    this.chosen = true;
    const session = this.session;
    void Promise.resolve(dueDate).then((due) => {
      if (session === this.session) this.dueDate.set(due);
    });
  }

  /** Busca el primer hueco y lo pone en el formulario, salvo que el usuario ya haya elegido hora. */
  private propose(): void {
    this.search?.unsubscribe();
    this.missing.set(null);
    this.searching.set(true);
    this.search = this.plan
      .firstSlot({ minutes: this.minutes(), hours: this.hours(), weekends: this.weekends(), dueDate: this.dueDate() })
      .pipe(timeout(WAIT_MS))
      .subscribe({
        next: (found) => {
          this.searching.set(false);
          this.calendar.set(found.calendar);
          if (this.chosen) return;
          if (!found.slot || found.slot.afterDueDate) {
            this.time.set('');
            this.missing.set(found);
          } else {
            this.fill(toInputs(found.slot.startUtc));
          }
        },
        error: () => {
          this.searching.set(false);
          if (!this.chosen) this.fill(nextHalfHour(new Date()));
        },
      });
  }

  /** Los eventos y los hábitos con hora que coinciden. Si los hábitos no se pueden leer, solo los eventos. */
  private busyAt(range: TimeRange): Observable<BusyItem[]> {
    const events = this.service
      .listEvents(range.start, range.end)
      .pipe(map((res): BusyItem[] => overlapping(res.value?.events ?? [], range, this.moving()?.eventId ?? null)));
    const habits = this.habits.occurrences(formatDay(range.start), formatDay(range.end)).pipe(
      timeout(HABITS_WAIT_MS),
      map((days) => overlappingHabits(days, range)),
      catchError(() => of<BusyItem[]>([])),
    );
    return combineLatest([events, habits]).pipe(
      map((found) => found.flat().sort((a, b) => Date.parse(a.start) - Date.parse(b.start))),
    );
  }

  /** La coincidencia se enseña enseguida, y el hueco que queda al terminar la última, cuando llega. */
  private withNext(range: TimeRange, events: BusyItem[]): Observable<Conflict | null> {
    if (events.length === 0) return of(null);
    const conflict: Conflict = { range, events, next: null };
    const next = this.plan
      .firstSlot({
        minutes: this.minutes(),
        hours: this.hours(),
        weekends: this.weekends(),
        dueDate: this.dueDate(),
        after: new Date(Math.max(...events.map((e) => Date.parse(e.end)))),
        ignoreEventId: this.moving()?.eventId,
      })
      .pipe(map(({ slot }) => ({ ...conflict, next: slot })), catchError(() => of(conflict)));
    return concat(of(conflict), next);
  }

  protected edit(field: WritableSignal<string>, value: string): void {
    this.chosen = true;
    field.set(value);
  }

  protected setMinutes(minutes: number): void {
    this.minutes.set(minutes);
    if (!this.chosen) this.propose();
  }

  protected setWeekends(include: boolean): void {
    this.weekends.set(include);
    saveWeekends(include);
    if (!this.chosen) this.propose();
  }

  /** Pone en el formulario un hueco ofrecido; no reserva. */
  protected use(slot: PlanSlot): void {
    this.chosen = true;
    this.fill(toInputs(slot.startUtc));
    // El botón pulsado desaparece: el foco pasa a la hora que acaba de cambiar.
    this.timeInput()?.focus();
  }

  protected slotDay(slot: PlanSlot): string {
    return dayLabel(parseApiDate(slot.startUtc));
  }

  protected slotTime(slot: PlanSlot): string {
    return toInputs(slot.startUtc).time;
  }

  protected isLate(slot: PlanSlot): boolean {
    const due = this.dueDate();
    return !!due && toInputs(slot.startUtc).day > due;
  }

  private fill({ day, time }: { day: string; time: string }): void {
    this.day.set(day);
    this.time.set(time);
  }

  private show(title: string, { day, time }: { day: string; time: string }, minutes: number): void {
    this.session++;
    this.search?.unsubscribe();
    this.chosen = false;
    this.searching.set(false);
    this.saving.set(false);
    this.justCreated.set(false);
    this.dueDate.set(null);
    this.hours.set(readHours());
    this.weekends.set(readWeekends());
    this.calendar.set(null);
    this.missing.set(null);
    this.title.set(title);
    this.day.set(day);
    this.time.set(time);
    this.minutes.set(minutes);
    this.durations.set(durationOptions(minutes));
    this.error.set(null);
    this.found.set(null);
    this.visible.set(true);
  }

  protected async save(): Promise<void> {
    const range = this.range();
    const moving = this.moving();
    const calendarId = this.calendarId();
    if (!range || this.saving() || (!moving && !calendarId)) return;
    const session = this.session;
    const current = () => session === this.session;
    this.chosen = true;
    this.saving.set(true);
    this.error.set(null);
    if (await this.hasNewOverlap(range)) {
      if (current()) this.saving.set(false);
      return;
    }
    // Mientras se comprobaba, el diálogo se ha cerrado o abierto para otra tarea: ya no se reserva.
    if (!current() || !this.visible()) {
      if (current()) this.saving.set(false);
      return;
    }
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
      if (current()) this.visible.set(false);
      this.changed.emit();
    } catch (err) {
      if (current()) this.error.set(apiErrorMessage(err, 'No se pudo contactar con el servidor. Inténtalo de nuevo.'));
      if (moving) this.changed.emit();
    } finally {
      if (current()) this.saving.set(false);
    }
  }

  /** Vuelve a mirar el rato justo antes de escribir; si hay algo que no se había enseñado, lo enseña. */
  private async hasNewOverlap(range: TimeRange): Promise<boolean> {
    const session = this.session;
    try {
      const events = await firstValueFrom(this.busyAt(range).pipe(timeout(WAIT_MS)));
      const key = (event: BusyItem) => `${event.calendarId}|${event.title}|${event.start}|${event.end}`;
      const shown = new Set(this.conflict()?.events.map(key));
      if (events.every((event) => shown.has(key(event)))) return false;
      if (session === this.session) {
        const same = () => session === this.session && range === this.range();
        this.withNext(range, events).subscribe((found) => {
          if (same()) this.found.set(found);
        });
      }
      return true;
    } catch {
      return false;
    }
  }
}

/** «vie, 15 ene». */
function dayLabel(date: Date): string {
  return date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
}
