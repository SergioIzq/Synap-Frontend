import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { PlanEvent, PlanHabit, PlanHours, TodayEvent, TodayTask, areaTone, durationLabel, focusLabel } from '../../../core/models';
import { NotificationService } from '../../../core/services/notification.service';
import { parseApiDate } from '../../../core/utils/dates';
import { TimePickerComponent } from '../../../shared/components/time-picker.component';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';
import { AreasStore } from '../../areas/store/areas.store';
import { PlanEntryDialogComponent } from '../components/plan-entry-dialog.component';
import { calendarStaleNotice, clock, eventTime } from '../day-thread';
import { PlanDay, PlanEntry, PlanStore, endOf, startOf } from '../store/plan.store';

type Row = { key: string; start: number; entry?: PlanEntry; event?: PlanEvent; habit?: PlanHabit };

/**
 * La página «Planificar» (specs/planificacion-del-dia): propone cuándo hacer las tareas de hoy o de
 * mañana en los huecos del calendario, deja ajustarlo y reserva el tiempo solo al aceptar.
 */
@Component({
  selector: 'app-plan-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonModule, FormsModule, MessageModule, PageHeaderComponent, PlanEntryDialogComponent, RouterLink,
    SelectButtonModule, SelectModule, SkeletonModule, TimePickerComponent,
  ],
  providers: [PlanStore],
  styles: [`
    :host { display: block; container-type: inline-size; }
    .page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 60rem; }
    ul { list-style: none; margin: 0; padding: 0; }
    h2 { margin: 0 0 0.4rem; font-size: var(--synap-text-lg); font-weight: 700; letter-spacing: -0.015em; }

    .card { padding: 1rem 1.25rem; border-radius: var(--synap-radius-card); background: var(--p-content-background); }
    .settings { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.9rem 1.5rem; }
    fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    legend, .label { display: block; padding: 0; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    .range { display: flex; align-items: center; gap: 0.4rem; }
    .range app-time-picker { width: 7rem; }
    .check { display: flex; align-items: center; gap: 0.35rem; cursor: pointer; }

    .rows > li { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr) auto; gap: 0.2rem 0.9rem; align-items: start; padding: 0.75rem 0; border-top: 1px solid var(--p-content-border-color); }
    .rows > li:first-child { border-top: 0; }
    .time { font-variant-numeric: tabular-nums; font-weight: 600; }
    .body { min-width: 0; padding-left: 0.8rem; border-left: 4px solid var(--color, var(--p-text-muted-color)); }
    .event .body { border-left-style: dotted; }
    .habit .body { border-left-style: double; }
    .event.reserved-area .body { border-left-style: dashed; }
    .event, .habit { color: var(--p-text-muted-color); }
    .title { color: inherit; font-weight: 600; line-height: 1.4; text-decoration: none; overflow-wrap: anywhere; }
    a.title:hover { text-decoration: underline; }
    .meta { display: flex; flex-wrap: wrap; gap: 0 0.85rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .kind { font-weight: 600; }
    .note { margin: 0.2rem 0 0; font-size: var(--synap-text-sm); overflow-wrap: anywhere; }
    .warn { color: var(--synap-warn); }
    .fail { color: var(--synap-overdue); }
    .actions { display: flex; }
    .reserved { font-size: var(--synap-text-sm); font-weight: 600; }

    .unplaced li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; padding: 0.45rem 0; }
    .muted { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .accept { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

    @container (max-width: 560px) {
      .card { padding: 0.9rem 1rem; }
      .rows > li { grid-template-columns: minmax(0, 1fr) auto; }
      .time { grid-column: 1; }
      .body { grid-column: 1 / -1; grid-row: 2; }
      .actions, .reserved { grid-column: 2; grid-row: 1; }
    }
  `],
  template: `
    <div class="page">
      <app-page-header heading="Planificar" [intro]="intro">
        <p-button label="Volver a Hoy" icon="pi pi-arrow-left" severity="secondary" [text]="true" routerLink="/app/hoy" />
        <p-button label="Volver a calcular" icon="pi pi-refresh" severity="secondary" [outlined]="true"
          [disabled]="store.saving() || store.loading()" (onClick)="recalculate()" />
      </app-page-header>

      <div class="card settings">
        <div>
          <span class="label" aria-hidden="true">Día</span>
          <p-selectbutton [options]="days" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" aria-label="Día"
            [disabled]="store.saving()" [ngModel]="day()" (ngModelChange)="changeDay($event)" />
        </div>
        <fieldset [disabled]="store.saving()">
          <legend>Horario</legend>
          <div class="range">
            <app-time-picker #from ariaLabel="Empiezo a las" [disabled]="store.saving()" [value]="store.hours().from" (committed)="changeHour('from', from)" />
            <span aria-hidden="true">–</span>
            <app-time-picker #to ariaLabel="Acabo a las" [disabled]="store.saving()" [value]="store.hours().to" (committed)="changeHour('to', to)" />
          </div>
        </fieldset>
        <fieldset [disabled]="store.saving()">
          <legend><label class="check"><input type="checkbox" [checked]="store.hours().hasBreak" (change)="toggleBreak($event)" /> Pausa</label></legend>
          <div class="range">
            <app-time-picker #breakFrom ariaLabel="La pausa empieza a las" [disabled]="store.saving() || !store.hours().hasBreak" [value]="store.hours().breakFrom" (committed)="changeHour('breakFrom', breakFrom)" />
            <span aria-hidden="true">–</span>
            <app-time-picker #breakTo ariaLabel="La pausa acaba a las" [disabled]="store.saving() || !store.hours().hasBreak" [value]="store.hours().breakTo" (committed)="changeHour('breakTo', breakTo)" />
          </div>
        </fieldset>
        <div>
          <label class="label" for="plan-area">Ámbito</label>
          <p-select inputId="plan-area" [options]="areaOptions()" optionLabel="label" optionValue="value" appendTo="body" size="small"
            [disabled]="store.saving()" [ngModel]="area()" (ngModelChange)="changeArea($event)" />
        </div>
      </div>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.plan() && store.loading()) {
        <p-skeleton height="16rem" />
      } @else if (store.plan(); as plan) {
        @if (staleNotice(); as notice) {
          <p-message severity="warn" size="small" styleClass="w-full"><span>{{ notice }}</span></p-message>
        }

        <section class="card" aria-labelledby="plan-list" [attr.aria-busy]="store.loading()">
          <h2 id="plan-list" #listHeading tabindex="-1">{{ dayTitle() }}</h2>
          @if (allDay().length > 0) {
            <p class="muted">Todo el día: {{ allDay().join(', ') }}</p>
          }
          @if (emptyText(); as text) {
            <p class="muted">{{ text }}</p>
          }
          @if (plan.alreadyReserved > 0) {
            <p class="muted">{{ plan.alreadyReserved === 1 ? '1 tarea ya tiene' : plan.alreadyReserved + ' tareas ya tienen' }} tiempo reservado, este día u otro antes de vencer.</p>
          }
          <ul class="rows">
            @for (row of rows(); track row.key) {
              @if (row.event; as event) {
                <li class="event" [class.reserved-area]="event.reservedAreaId" [style.--color]="event.calendarColor">
                  <span class="time">{{ timeOfEvent(event) }}</span>
                  <div class="body">
                    <span class="title">{{ event.title || '(sin título)' }}</span>
                    <div class="meta"><span class="kind"><i [class]="event.reservedAreaId ? 'pi pi-bookmark' : 'pi pi-calendar'" aria-hidden="true"></i> {{ event.reservedAreaId ? 'Rato reservado' : 'Evento' }}</span>@if (event.calendarName) { <span>{{ event.calendarName }}</span> }</div>
                  </div>
                </li>
              } @else if (row.habit; as habit) {
                <li class="habit" [style.--color]="tone(habit.color ?? null)">
                  <span class="time">{{ timeOfHabit(habit) }}</span>
                  <div class="body">
                    <span class="title">{{ habit.name }}</span>
                    <div class="meta"><span class="kind"><i class="pi pi-check-circle" aria-hidden="true"></i> Hábito</span></div>
                  </div>
                </li>
              } @else if (row.entry; as entry) {
                <li class="task" [style.--color]="tone(entry.task.areaColor)">
                  <span class="time">{{ timeOf(entry) }}</span>
                  <div class="body">
                    <a class="title" [routerLink]="['/app/tareas', entry.task.id]">{{ entry.task.title }}</a>
                    <div class="meta">
                      <span class="kind"><i class="pi pi-check-square" aria-hidden="true"></i> Tarea</span>
                      <span>{{ entry.task.areaName }}</span>
                      <span>{{ duration(entry.minutes) }}@if (entry.assumed) {&ngsp;(supuesta, sin estimar)}</span>
                      @if (doneOf(entry); as text) { <span>{{ text }}</span> }
                      @if (calendarName(entry); as name) { <span>En {{ name }}</span> }
                    </div>
                    @if (overlapText(entry); as text) {
                      <p class="note warn"><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> Coincide con {{ text }}.</p>
                    }
                    @if (entry.error) {
                      <p class="note fail"><i class="pi pi-times-circle" aria-hidden="true"></i> No se ha reservado: {{ entry.error }}</p>
                    }
                  </div>
                  @switch (entry.state) {
                    @case ('reserved') { <span class="reserved"><i class="pi pi-check" aria-hidden="true"></i> Reservada</span> }
                    @case ('saving') { <span class="reserved"><i class="pi pi-spin pi-spinner" aria-hidden="true"></i> Reservando…</span> }
                    @default {
                      <div class="actions">
                        <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [rounded]="true" [attr.data-edit]="entry.task.id"
                          [ariaLabel]="'Cambiar en el plan: ' + entry.task.title" [disabled]="store.saving()" (onClick)="dialog.open(entry)" />
                        <p-button icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true"
                          [ariaLabel]="'Quitar del plan: ' + entry.task.title" [disabled]="store.saving()" (onClick)="remove(entry)" />
                      </div>
                    }
                  }
                </li>
              }
            }
          </ul>
        </section>

        @if (plan.unplaced.total > 0) {
          <section class="card unplaced" aria-labelledby="plan-unplaced">
            <h2 id="plan-unplaced">No caben</h2>
            <ul>
              @for (item of plan.unplaced.items; track item.task.id) {
                <li>
                  <a class="title" [routerLink]="['/app/tareas', item.task.id]">{{ item.task.title }}</a>
                  <span class="muted">{{ duration(item.minutes) }}@if (item.durationAssumed) {&ngsp;(supuesta, sin estimar)}@if (doneOf(item); as text) {, {{ text }}}</span>
                </li>
              }
            </ul>
            @if (plan.unplaced.total > plan.unplaced.items.length) {
              <p class="muted">Y {{ plan.unplaced.total - plan.unplaced.items.length }} más</p>
            }
          </section>
        }

        @if (store.calendars().length === 0) {
          @if (store.calendarsError(); as message) {
            <p class="muted" role="alert">{{ message }}</p>
          } @else {
            <p class="muted">Para reservar este tiempo, conecta o activa un calendario en <a routerLink="/app/settings">Configuración</a>.</p>
          }
        } @else if (store.pending().length > 0) {
          <div class="accept">
            <p-button [label]="acceptLabel()" icon="pi pi-calendar-plus" [loading]="store.saving()" [disabled]="store.loading()" (onClick)="accept()" />
            <span class="muted">Hasta que lo pulses no se escribe nada en tu calendario.</span>
          </div>
        }
      }
      <p class="sr" role="status">{{ status() }}</p>
    </div>
    <app-plan-entry-dialog #dialog (saved)="announceChange($event)" (closed)="focusEntry($event)" />
  `,
})
export class PlanPage implements OnInit {
  protected readonly store = inject(PlanStore);
  protected readonly areas = inject(AreasStore);
  private readonly confirmation = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly listHeading = viewChild<ElementRef<HTMLElement>>('listHeading');

  protected readonly duration = durationLabel;
  protected readonly days: { label: string; value: PlanDay }[] = [
    { label: 'Hoy', value: 'today' },
    { label: 'Mañana', value: 'tomorrow' },
  ];
  /** Lo que enseñan los selectores: vuelve a lo guardado si se cancela el cambio. */
  protected readonly day = signal<PlanDay>(this.store.day());
  protected readonly area = signal(this.store.area() ?? '');
  /** Un solo aviso por acción para lectores de pantalla. */
  protected readonly status = signal('');
  private left = false;
  private asking = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.left = true));
  }

  async ngOnInit(): Promise<void> {
    const { queryParamMap: link } = this.route.snapshot;
    this.store.openAt(link.get('dia'), link.get('ambito'));
    this.day.set(this.store.day());
    this.area.set(this.store.area() ?? '');
    await this.run(() => this.store.load());
  }

  protected readonly areaOptions = computed(() => [
    { label: 'Todos', value: '' },
    ...this.areas.roots().map((root) => ({ label: root.name, value: root.id })),
  ]);

  protected readonly rows = computed<Row[]>(() => {
    const events = (this.store.plan()?.events ?? []).filter((event) => !event.allDay);
    return [
      ...events.map((event, i) => ({ key: `event-${i}`, start: parseApiDate(event.startUtc).getTime(), event })),
      ...(this.store.plan()?.habits ?? []).map((habit) => ({ key: `habit-${habit.id}`, start: parseApiDate(habit.startUtc).getTime(), habit })),
      ...this.store.entries().map((entry) => ({ key: entry.task.id, start: startOf(entry), entry })),
    ].sort((a, b) => a.start - b.start);
  });

  protected readonly allDay = computed(() =>
    (this.store.plan()?.events ?? []).filter((event) => event.allDay).map((event) => event.title || '(sin título)'),
  );

  protected readonly intro = 'Encaja tus tareas en los huecos del día. Ajusta lo que quieras y reserva el tiempo cuando te convenza.';

  protected readonly dayTitle = computed(() => {
    const date = new Date(`${this.store.plan()!.date}T00:00:00`);
    const text = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  });

  protected readonly emptyText = computed(() => {
    const plan = this.store.plan();
    if (!plan || this.store.entries().length > 0) return '';
    if (plan.items.length > 0) return 'Has quitado todas las tareas del plan.';
    return plan.unplaced.total > 0 ? 'Ninguna tarea cabe en este horario.' : 'No hay tareas que planificar para este día.';
  });

  protected readonly staleNotice = computed(() => calendarStaleNotice(this.store.plan()?.calendar ?? null));

  protected readonly acceptLabel = computed(() => {
    const pending = this.store.pending();
    const verb = pending.some((entry) => entry.error) ? 'Reintentar' : 'Reservar';
    return `${verb} ${pending.length === 1 ? '1 bloque' : `${pending.length} bloques`}`;
  });

  /** «Llevas 50 min de 2 h»: por eso dura menos de lo estimado. */
  protected doneOf({ task, focusedSeconds }: { task: TodayTask; focusedSeconds?: number }): string {
    return focusedSeconds && task.estimatedMinutes ? `llevas ${focusLabel(focusedSeconds)} de ${durationLabel(task.estimatedMinutes)}` : '';
  }

  protected timeOf(entry: PlanEntry): string {
    return `${clock(startOf(entry))} – ${clock(endOf(entry))}`;
  }

  protected timeOfEvent(event: TodayEvent): string {
    const day = new Date(`${this.store.plan()!.date}T00:00:00`);
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    return eventTime(parseApiDate(event.startUtc).getTime(), parseApiDate(event.endUtc).getTime(), day.getTime(), next.getTime()).replace(' a ', ' – ');
  }

  protected timeOfHabit(habit: PlanHabit): string {
    return `${clock(parseApiDate(habit.startUtc))} – ${clock(parseApiDate(habit.endUtc))}`;
  }

  protected calendarName(entry: PlanEntry): string | undefined {
    return this.store.calendars().find((calendar) => calendar.id === entry.calendarId)?.name;
  }

  protected overlapText(entry: PlanEntry): string {
    const [first, ...rest] = this.store.overlaps().get(entry.task.id) ?? [];
    if (!first) return '';
    return rest.length === 0 ? `«${first}»` : `«${first}» y ${rest.length} más`;
  }

  protected tone(color: string | null): string | null {
    return areaTone(color);
  }

  protected async changeDay(day: PlanDay): Promise<void> {
    this.day.set(day);
    if (day !== this.store.day() && (await this.canDiscard())) await this.run(() => this.store.setDay(day));
    this.day.set(this.store.day());
  }

  protected async changeArea(area: string): Promise<void> {
    this.area.set(area);
    if ((area || null) !== this.store.area() && (await this.canDiscard())) await this.run(() => this.store.setArea(area || null));
    this.area.set(this.store.area() ?? '');
  }

  /** Al salir del campo y no en cada tecla: escribir una hora pasa por valores intermedios. */
  protected async changeHour(field: Exclude<keyof PlanHours, 'hasBreak'>, picker: TimePickerComponent): Promise<void> {
    const time = picker.value();
    if (time === this.store.hours()[field] || this.asking) return;
    if (await this.canDiscard()) await this.run(() => this.store.setHours({ [field]: time }));
    else picker.value.set(this.store.hours()[field]);
  }

  protected async toggleBreak(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (await this.canDiscard()) await this.run(() => this.store.setHours({ hasBreak: input.checked }));
    else input.checked = this.store.hours().hasBreak;
  }

  protected async recalculate(): Promise<void> {
    if (await this.canDiscard()) await this.run(() => this.store.load());
  }

  protected remove(entry: PlanEntry): void {
    this.store.remove(entry.task.id);
    this.status.set(`«${entry.task.title}» quitada del plan.`);
    this.listHeading()?.nativeElement.focus();
  }

  protected announceChange(taskId: string): void {
    const entry = this.store.entries().find((e) => e.task.id === taskId);
    if (!entry) return;
    const overlap = this.overlapText(entry);
    this.status.set(`«${entry.task.title}», ${this.timeOf(entry)}.${overlap ? ` Coincide con ${overlap}.` : ''}`);
  }

  protected focusEntry(taskId: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`[data-edit="${taskId}"] button`)?.focus();
  }

  protected async accept(): Promise<void> {
    const total = this.store.pending().length;
    const failed = await this.store.accept();
    if (failed === null) return;
    if (failed === 0) {
      this.notifications.success('Plan reservado', total === 1 ? '1 bloque en tu calendario' : `${total} bloques en tu calendario`);
      if (!this.left) await this.router.navigateByUrl('/app/hoy');
      return;
    }
    const text = failed === 1 ? 'No se ha podido reservar 1 tarea' : `No se han podido reservar ${failed} tareas`;
    this.status.set(`${text}. Revisa el motivo y reinténtalo.`);
    if (this.left) this.notifications.error('Plan reservado a medias', text);
  }

  private async run(load: () => Promise<void>): Promise<void> {
    await load();
    this.area.set(this.store.area() ?? '');
    const plan = this.store.plan();
    if (plan) this.status.set(`${this.dayTitle()}: ${plan.items.length} tareas propuestas, ${plan.unplaced.total} sin hueco.`);
  }

  /** Recalcular descarta los ajustes: si los hay, pregunta. */
  private canDiscard(): Promise<boolean> {
    if (!this.store.adjusted()) return Promise.resolve(true);
    this.asking = true;
    return new Promise<boolean>((resolve) =>
      this.confirmation.confirm({
        header: 'Descartar los cambios del plan',
        message: 'Se calculará un plan nuevo y perderás los cambios que has hecho en este. ¿Continuar?',
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: 'Descartar cambios',
        rejectLabel: 'Seguir con este plan',
        acceptButtonProps: { severity: 'danger' },
        rejectButtonProps: { severity: 'secondary', text: true },
        accept: () => resolve(true),
        reject: () => resolve(false),
      }),
    ).finally(() => (this.asking = false));
  }
}
