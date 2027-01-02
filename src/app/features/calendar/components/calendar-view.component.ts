import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Calendar as FullCalendar, EventApi, EventClickArg } from '@fullcalendar/core';
import esLocale from '@fullcalendar/core/locales/es';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import luxon3Plugin from '@fullcalendar/luxon3';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { FocusStore } from '../../../core/stores/focus.store';
import { CalendarStore } from '../store/calendar.store';
import { ALL_AREAS, CalendarAreaFilter, CalendarEventAreaBlock, CalendarEventBlock, CalendarEventDto } from '../services/calendar.models';
import { AreasStore } from '../../areas/store/areas.store';
import { browserTimezone, formatDateTime } from '../../../core/utils/dates';
import { HabitOccurrence, TaskSummary, areaTone, habitRange, habitTimeLabel, isOverdue, parseDay, todayIso } from '../../../core/models';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TimeBlockActions } from '../services/time-block-actions.service';
import { TimeBlockDialogComponent } from './time-block-dialog.component';
import { textOn } from '../../../core/utils/color';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';

const MOBILE_BREAKPOINT = 768;

type ViewType = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek';

@Component({
  selector: 'app-calendar-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, ButtonModule, FormsModule, MessageModule, RouterLink, SelectModule, SelectButtonModule, SkeletonModule, TimeBlockDialogComponent, ToggleSwitchModule],
  styles: [`
    :host { display: block; }

    /* Ocupa todo el alto del área de contenido (100dvh menos su padding de 2rem arriba y abajo). */
    .page { display: flex; flex-direction: column; gap: 0.85rem; height: calc(100dvh - 4rem - var(--synap-focus-h, 0px)); }

    /* Solo la primera letra: «3 de diciembre de 2026», no «3 De Diciembre De 2026». */
    app-page-header { margin-bottom: 0; ::ng-deep .intro::first-letter { text-transform: uppercase; } }

    .sync {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);
    }

    .toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.6rem;
    }

    .nav { display: flex; align-items: center; gap: 0.25rem; }

    .scope { margin-left: auto; }

    .cal-toggles { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }

    .tasks-switch {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      margin-right: 0.4rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-color);
      cursor: pointer;
    }

    .cal-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.25rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: 999px;
      background: var(--p-content-background);
      color: var(--p-text-color);
      font: inherit;
      font-size: var(--synap-text-xs);
      cursor: pointer;
      transition: opacity 0.15s, background 0.15s;

      &:hover { background: var(--p-content-hover-background); }
      &.hidden { opacity: 0.45; .cal-dot { background: transparent !important; } }
    }

    .cal-dot {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
      border: 2px solid currentColor;
      border-color: inherit;
    }

    .fc-container {
      flex: 1;
      min-height: 24rem;
      padding: 0.5rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
    }

    @media (max-width: 767px) {
      .page { height: auto; }
      .scope { margin-left: 0; }
      .fc-container { flex: none; height: auto; min-height: 0; padding: 0; border: 0; background: none; }
    }

    .event-panel {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 200;
      background: var(--p-content-background);
      color: var(--p-text-color);
      border-top: 1px solid var(--p-content-border-color);
      border-radius: 12px 12px 0 0;
      padding: 1.25rem 1rem calc(2rem + env(safe-area-inset-bottom));
      max-height: 60dvh;
      overflow-y: auto;
      box-shadow: 0 -8px 32px rgba(0, 0, 0, 0.25);

      .panel-head { display: flex; align-items: flex-start; gap: 0.5rem; }
      h4 { flex: 1; margin: 0.25rem 0 0.5rem; font-size: var(--synap-text-md); }
      .meta { display: flex; align-items: center; gap: 0.4rem; margin: 0 0 0.3rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
      .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.85rem; }
      .desc { font-size: var(--synap-text-sm); margin: 0.75rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }

      @media (min-width: 768px) {
        inset: auto 1.5rem 1.5rem auto;
        width: 360px;
        border: 1px solid var(--p-content-border-color);
        border-radius: 10px;
        max-height: 50vh;
        padding-bottom: 1.25rem;
      }
    }
  `],
  template: `
    <div class="page">
      @if (!store.hasCalendar()) {
        @if (store.loading()) {
          <p-skeleton height="30rem" />
        } @else {
          <app-page-header heading="Calendario" />
          <div class="empty-block no-calendar">
            <i class="pi pi-calendar"></i>
            <h2>No tienes ningún calendario conectado</h2>
            <p>Conecta tu calendario CalDAV y Synap te enseñará aquí tus eventos.</p>
            <p-button label="Conectar en Configuración" icon="pi pi-cog" size="small" routerLink="/app/settings" />
          </div>
        }
      } @else {
        <app-page-header heading="Calendario" [intro]="rangeTitle()">
          <div class="sync">
            @if (lastSyncedAt(); as t) {
              <span>Sincronizado el {{ t }}</span>
            }
            <p-button
              [label]="syncLabel()"
              icon="pi pi-refresh"
              size="small"
              severity="secondary"
              [outlined]="true"
              [loading]="store.syncing()"
              [disabled]="store.syncWait() > 0"
              (onClick)="sync()"
            />
          </div>
        </app-page-header>

        @if (store.syncError(); as err) {
          <p-message severity="error" size="small">{{ err }}</p-message>
        }

        <div class="toolbar">
          <div class="nav">
            <p-button icon="pi pi-chevron-left" size="small" severity="secondary" [text]="true" ariaLabel="Anterior" (onClick)="fc?.prev()" />
            <p-button label="Hoy" size="small" severity="secondary" [outlined]="true" (onClick)="fc?.today()" />
            <p-button icon="pi pi-chevron-right" size="small" severity="secondary" [text]="true" ariaLabel="Siguiente" (onClick)="fc?.next()" />
          </div>

          <p-selectbutton
            [options]="viewOptions"
            optionLabel="label"
            optionValue="value"
            [allowEmpty]="false"
            size="small"
            [ngModel]="currentView()"
            (ngModelChange)="changeView($event)"
            aria-label="Vista"
          />

          @if (enabledCalendars().length > 0) {
            <p-button label="Reservar" icon="pi pi-calendar-plus" size="small" severity="secondary" [outlined]="true" (onClick)="reserve()" />
          }

          <p-select
            class="scope"
            [options]="areaOptions()"
            optionLabel="label"
            optionValue="value"
            size="small"
            [ngModel]="store.area()"
            (ngModelChange)="setArea($event)"
            ariaLabel="Ámbito"
          />
        </div>

        <div class="cal-toggles">
          <label class="tasks-switch">
            <p-toggleswitch [ngModel]="store.showTasks()" (ngModelChange)="store.setShowTasks($event)" inputId="show-tasks" />
            Mostrar tareas
          </label>
          <label class="tasks-switch">
            <p-toggleswitch [ngModel]="store.showUntimedHabits()" (ngModelChange)="store.setShowUntimedHabits($event)" inputId="show-untimed-habits" />
            Mostrar hábitos sin hora
          </label>
          @for (cal of enabledCalendars(); track cal.id) {
            <button
              type="button"
              class="cal-toggle"
              [class.hidden]="store.hiddenCalendars().has(cal.id)"
              [attr.aria-pressed]="!store.hiddenCalendars().has(cal.id)"
              (click)="store.toggleCalendarVisibility(cal.id)"
            >
              <span class="cal-dot" [style.background]="cal.color" [style.border-color]="cal.color"></span>
              {{ cal.name }}
            </button>
          }
        </div>

        <div #calEl class="fc-container"></div>
      }

      @if (selectedEvent(); as ev) {
        <div class="event-panel" role="dialog" aria-label="Detalle del evento">
          <div class="panel-head">
            <h4>{{ ev.title }}</h4>
            <p-button icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Cerrar" (onClick)="selectedEvent.set(null)" />
          </div>
          <p class="meta"><i class="pi pi-clock"></i> {{ formatEventDate(ev) }}</p>
          @if (ev.recurring) {
            <p class="meta"><i class="pi pi-refresh"></i> Evento recurrente</p>
          }
          @if (ev.location) {
            <p class="meta"><i class="pi pi-map-marker"></i> {{ ev.location }}</p>
          }
          <p class="meta">
            <span class="cal-dot" [style.background]="calendarColor(ev.calendarId)" [style.border-color]="calendarColor(ev.calendarId)"></span>
            {{ calendarName(ev.calendarId) }}@if (ev.areaName) { · {{ ev.areaName }} }
          </p>
          @if (ev.description) {
            <p class="desc">{{ ev.description }}</p>
          }
          @if (ev.block; as block) {
            @if (ev.recurring || ev.allDay) {
              <p class="meta">Para cambiarlo, hazlo en tu aplicación de calendario.</p>
            }
            <div class="actions">
              <p-button label="Abrir tarea" icon="pi pi-check-square" size="small" [routerLink]="['/app/tareas', block.taskId]" />
              @if (!block.taskDone) {
                <p-button label="Empezar pomodoro" icon="pi pi-play" size="small" severity="secondary" [outlined]="true" (onClick)="startFocus(ev, block)" />
              }
              @if (block.movable) {
                <p-button label="Mover" icon="pi pi-clock" size="small" severity="secondary" [outlined]="true" (onClick)="moveBlock(ev, block)" />
              }
              @if (!ev.recurring) {
                <p-button label="Quitar" icon="pi pi-trash" size="small" severity="danger" [outlined]="true" (onClick)="removeBlock(ev, block.eventId)" />
              }
            </div>
          } @else if (ev.areaBlock; as block) {
            <p class="meta"><i class="pi pi-bookmark"></i> Rato reservado, sin tarea concreta</p>
            @if (ev.recurring || ev.allDay) {
              <p class="meta">Para cambiarlo, hazlo en tu aplicación de calendario.</p>
            }
            <div class="actions">
              <p-button label="Abrir elemento" icon="pi pi-sitemap" size="small" [routerLink]="['/app/ambitos', block.areaId]" />
              @if (!block.archived) {
                <p-button label="Empezar pomodoro" icon="pi pi-play" size="small" severity="secondary" [outlined]="true" (onClick)="startAreaFocus(block)" />
              }
              @if (block.movable) {
                <p-button label="Mover" icon="pi pi-clock" size="small" severity="secondary" [outlined]="true" (onClick)="moveBlock(ev, block)" />
              }
              @if (!ev.recurring) {
                <p-button label="Quitar" icon="pi pi-trash" size="small" severity="danger" [outlined]="true" (onClick)="removeBlock(ev, block.eventId)" />
              }
            </div>
          }
        </div>
      }

      @if (selectedHabit(); as habit) {
        <div class="event-panel" role="dialog" aria-label="Detalle del hábito">
          <div class="panel-head">
            <h4>{{ habit.name }}</h4>
            <p-button icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Cerrar" (onClick)="habitKey.set(null)" />
          </div>
          <p class="meta"><i class="pi pi-clock"></i> {{ formatHabitDate(habit) }}</p>
          <p class="meta" role="status"><i [class]="habit.done ? 'pi pi-check-circle' : 'pi pi-circle'"></i> Hábito, {{ habit.done ? 'cumplido' : 'sin cumplir' }}</p>
          @if (habitError(); as message) {
            <p class="desc" role="alert">{{ message }}</p>
          }
          <div class="actions">
            @if (habit.canMark) {
              <p-button [label]="habit.done ? 'Desmarcar' : 'Marcar como cumplido'" [icon]="habit.done ? 'pi pi-undo' : 'pi pi-check'" size="small"
                [outlined]="habit.done" (onClick)="toggleHabit(habit)" />
            }
            <p-button label="Ver hábitos" icon="pi pi-chart-line" size="small" severity="secondary" [outlined]="true" routerLink="/app/habitos" />
          </div>
        </div>
      }

      <app-time-block-dialog (changed)="blocksChanged()" />
    </div>
  `,
})
export class CalendarViewComponent implements OnDestroy {
  private readonly calEl = viewChild<ElementRef<HTMLDivElement>>('calEl');

  protected readonly store = inject(CalendarStore);
  private readonly router = inject(Router);
  private readonly timeBlocks = inject(TimeBlockActions);
  private readonly focus = inject(FocusStore);
  private readonly blockDialog = viewChild.required(TimeBlockDialogComponent);
  /** Bloques arrastrados que aún se están guardando: no pueden volver a arrastrarse. */
  private readonly savingBlocks = new Set<string>();

  protected fc: FullCalendar | null = null;
  private readonly fcReady = signal(false);
  /**
   * FullCalendar solo se re-mide al redimensionar la ventana. La página entra con una animación
   * (position: absolute) y la barra cambia de alto, así que se re-mide cuando cambia el contenedor.
   */
  private resizeObserver: ResizeObserver | null = null;
  protected readonly currentView = signal<ViewType | ''>('');
  protected readonly rangeTitle = signal('');
  protected readonly selectedEvent = signal<CalendarEventDto | null>(null);
  protected readonly habitKey = signal<{ habitId: string; day: string } | null>(null);
  protected readonly habitError = signal<string | null>(null);
  private markingHabit = false;
  /** Sale del store, así que cambia al marcarlo. */
  protected readonly selectedHabit = computed(() => {
    const key = this.habitKey();
    return key ? (this.store.visibleHabits().find((h) => h.habitId === key.habitId && h.day === key.day) ?? null) : null;
  });

  protected readonly viewOptions: { label: string; value: ViewType }[] = [
    { label: 'Día', value: 'timeGridDay' },
    { label: 'Semana', value: 'timeGridWeek' },
    { label: 'Mes', value: 'dayGridMonth' },
    { label: 'Agenda', value: 'listWeek' },
  ];

  private readonly areas = inject(AreasStore);

  /** «Todos» y cada ámbito no archivado (specs/calendar-integration «Selector de ámbito»). */
  protected readonly areaOptions = computed<{ label: string; value: CalendarAreaFilter }[]>(() => [
    { label: 'Todos', value: ALL_AREAS },
    ...this.areas.roots().map((root) => ({ label: root.name, value: root.id })),
  ]);

  protected readonly enabledCalendars = computed(() => this.store.calendars().filter((c) => c.enabled !== false));

  protected readonly lastSyncedAt = computed(() => {
    const dates = this.store.calendars()
      .map((c) => c.lastSyncedAt)
      .filter((d): d is string => !!d);
    if (!dates.length) return null;
    const latest = dates.reduce((a, b) => (Date.parse(normalize(a)) >= Date.parse(normalize(b)) ? a : b));
    return formatDateTime(latest);
  });

  protected readonly syncLabel = computed(() => {
    const wait = this.store.syncWait();
    if (wait > 0) return `Espera ${wait} s`;
    return this.store.syncing() ? 'Sincronizando…' : 'Sincronizar ahora';
  });

  constructor() {
    void this.areas.ensureLoaded();

    // El contenedor solo existe cuando ya hay calendarios: se crea FullCalendar en cuanto aparece.
    effect(() => {
      const el = this.calEl();
      untracked(() => {
        if (el && !this.fc) {
          this.initCalendar(el.nativeElement);
        } else if (!el && this.fc) {
          this.teardown();
        }
      });
    });

    // Tres fuentes: los eventos de los calendarios, las tareas con fecha límite y los hábitos.
    effect(() => {
      const events = this.store.visibleEvents();
      const tasks = this.store.visibleTasks();
      const habits = this.store.visibleHabits();
      if (!this.fcReady() || !this.fc) return;
      const today = todayIso();
      this.fc.removeAllEventSources();
      this.fc.addEventSource(events.map(toFcEvent));
      this.fc.addEventSource(tasks.map((task) => toFcTask(task, today)));
      this.fc.addEventSource(habits.map(toFcHabit));
    });
  }

  protected initCalendar(el: HTMLElement): void {
    const isMobile = window.innerWidth < MOBILE_BREAKPOINT;

    this.fc = new FullCalendar(el, {
      plugins: [dayGridPlugin, timeGridPlugin, listPlugin, luxon3Plugin, interactionPlugin],
      locale: esLocale,
      initialView: isMobile ? 'listWeek' : 'timeGridWeek',
      timeZone: browserTimezone() ?? 'local',
      headerToolbar: false,
      height: isMobile ? 'auto' : '100%',
      firstDay: 1,
      nowIndicator: true,
      dayMaxEvents: true,
      // Abre la rejilla en la hora actual (2 h antes), no a primera hora.
      scrollTime: `${String(Math.max(0, new Date().getHours() - 2)).padStart(2, '0')}:00:00`,
      slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
      eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
      allDayText: 'Todo el día',
      noEventsText: 'Sin eventos en estas fechas',
      // Nada se arrastra salvo los bloques que toFcEvent habilita, en pasos de 15 minutos.
      editable: false,
      snapDuration: '00:15:00',
      // Ni a la franja de todo el día ni mientras se guarda el cambio anterior.
      eventAllow: (span, event) => !span.allDay && !this.savingBlocks.has(event?.extendedProps['blockId'] as string),
      eventDrop: (arg) => void this.saveDragged(arg.event, arg.revert),
      eventResize: (arg) => void this.saveDragged(arg.event, arg.revert),
      eventDidMount: (arg) => {
        const color = arg.event.extendedProps['taskColor'] as string | undefined;
        if (color) arg.el.style.setProperty('--task-color', color);
      },
      eventClick: (arg: EventClickArg) => {
        // Una tarea es de solo lectura aquí: pulsarla abre su detalle.
        const taskId = arg.event.extendedProps['taskId'] as string | undefined;
        if (taskId) {
          arg.jsEvent.preventDefault();
          void this.router.navigate(['/app/tareas', taskId]);
          return;
        }
        const { habitId, day } = arg.event.extendedProps as { habitId?: string; day?: string };
        this.habitError.set(null);
        this.habitKey.set(habitId && day ? { habitId, day } : null);
        const ev = this.store.events().find((e) => e.id === arg.event.id) ?? null;
        this.selectedEvent.set(ev);
      },
      datesSet: (info) => {
        this.currentView.set(info.view.type as ViewType);
        this.rangeTitle.set(info.view.title);
        void this.store.loadEvents(info.start, info.end);
      },
    });

    this.fc.render();
    this.fcReady.set(true);

    if (typeof ResizeObserver !== 'undefined') {
      let frame = 0;
      this.resizeObserver = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => this.fc?.updateSize());
      });
      this.resizeObserver.observe(el);
    }
  }

  /** Guarda un bloque soltado en otra hora; si no se puede, vuelve a donde estaba. */
  protected async saveDragged(event: Pick<EventApi, 'start' | 'end' | 'extendedProps'>, revert: () => void): Promise<void> {
    const id = event.extendedProps['blockId'] as string;
    const start = event.start!;
    this.selectedEvent.set(null);
    this.savingBlocks.add(id);
    try {
      // Un evento sin fin se pinta con una hora, la duración por defecto de FullCalendar.
      if (!(await this.timeBlocks.move(id, start, event.end ?? new Date(start.getTime() + 3_600_000)))) revert();
      await this.store.refreshEvents();
    } finally {
      this.savingBlocks.delete(id);
    }
  }

  protected moveBlock(event: CalendarEventDto, block: CalendarEventBlock | CalendarEventAreaBlock): void {
    this.blockDialog().openMove(
      { eventId: block.eventId, calendarName: this.calendarName(event.calendarId), start: event.start, end: event.end },
      event.title,
      'taskId' in block ? this.store.taskOf(block.taskId) : null,
    );
  }

  /** Un rato para un elemento, con el del filtro propuesto. */
  protected reserve(): void {
    const area = this.store.area();
    this.selectedEvent.set(null);
    this.blockDialog().openReserveArea({ id: area === ALL_AREAS ? null : area });
  }

  protected startAreaFocus({ areaId }: CalendarEventAreaBlock): void {
    this.selectedEvent.set(null);
    this.focus.open({ areaId });
  }

  /** El elemento lo pone la tarea: el evento solo conoce el del calendario. */
  protected startFocus(event: CalendarEventDto, { taskId }: CalendarEventBlock): void {
    this.selectedEvent.set(null);
    this.focus.open({ taskId, taskTitle: event.title });
  }

  protected async removeBlock(event: CalendarEventDto, eventId: string): Promise<void> {
    if (await this.timeBlocks.confirmRemove(eventId, event.title, event.areaBlock ? 'area' : 'task')) this.blocksChanged();
  }

  protected blocksChanged(): void {
    this.selectedEvent.set(null);
    void this.store.refreshEvents();
  }

  private teardown(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.fc?.destroy();
    this.fc = null;
    this.fcReady.set(false);
  }

  protected changeView(view: ViewType): void {
    this.fc?.changeView(view);
  }

  protected setArea(area: CalendarAreaFilter): void {
    this.store.setArea(area);
  }

  protected async sync(): Promise<void> {
    await this.store.requestSync();
  }

  /** El botón no se desactiva mientras guarda: perdería el foco del teclado. */
  protected async toggleHabit(habit: HabitOccurrence): Promise<void> {
    if (this.markingHabit) return;
    this.markingHabit = true;
    this.habitError.set(null);
    try {
      await this.store.markHabit(habit, !habit.done);
    } catch (err) {
      this.habitError.set((err as Error).message);
    } finally {
      this.markingHabit = false;
    }
  }

  protected formatHabitDate(habit: HabitOccurrence): string {
    return [parseDay(habit.day).toLocaleDateString('es-ES', { dateStyle: 'full' }), habitTimeLabel(habit)].filter(Boolean).join(' · ');
  }

  protected formatEventDate(e: CalendarEventDto): string {
    if (e.allDay) {
      return e.date
        ? new Date(`${e.date}T00:00:00`).toLocaleDateString('es-ES', { dateStyle: 'full' }) + ' · todo el día'
        : 'Todo el día';
    }
    const start = new Date(e.start).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
    const end = new Date(e.end).toLocaleTimeString('es-ES', { timeStyle: 'short' });
    return `${start} – ${end}`;
  }

  protected calendarName(calId: string): string {
    return this.store.calendars().find((c) => c.id === calId)?.name ?? '';
  }

  protected calendarColor(calId: string): string {
    return this.store.calendars().find((c) => c.id === calId)?.color ?? '#888';
  }

  ngOnDestroy(): void {
    this.teardown();
  }
}

function normalize(value: string): string {
  return /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`;
}

/**
 * Una tarea como elemento de día completo en su fecha límite, de solo lectura (no se arrastra ni se
 * redimensiona) y con el color efectivo de su elemento.
 */
export function toFcTask(task: TaskSummary, today: string): object {
  const color = areaTone(task.areaColor) ?? 'var(--p-text-muted-color)';
  const classNames = ['synap-task'];
  if (task.status === 'done') classNames.push('synap-task--done');
  else if (isOverdue(task, today)) classNames.push('synap-task--overdue');
  if (task.recurrence) classNames.push('synap-task--recurring');
  return {
    id: `task-${task.id}`,
    title: task.title,
    start: task.dueDate,
    allDay: true,
    editable: false,
    startEditable: false,
    durationEditable: false,
    backgroundColor: 'transparent',
    borderColor: color,
    textColor: 'inherit',
    classNames,
    // El color viaja como variable CSS (eventDidMount) para el borde y el fondo suave.
    extendedProps: { taskId: task.id, taskColor: color },
    display: 'block',
  };
}

/** Un hábito en su franja, o de todo el día si no tiene hora. No se arrastra: su hora se cambia en «Hábitos». */
export function toFcHabit(habit: HabitOccurrence): object {
  const color = areaTone(habit.color) ?? 'var(--p-primary-color)';
  const range = habitRange(habit.day, habit);
  return {
    id: `habit-${habit.habitId}-${habit.day}`,
    title: habit.name,
    ...(range ? { start: range.start.toISOString(), end: range.end.toISOString(), allDay: false } : { start: habit.day, allDay: true }),
    editable: false,
    startEditable: false,
    durationEditable: false,
    backgroundColor: 'transparent',
    borderColor: color,
    textColor: 'inherit',
    classNames: ['synap-habit', ...(habit.done ? ['synap-habit--done'] : [])],
    extendedProps: { habitId: habit.habitId, day: habit.day, taskColor: color },
    display: 'block',
  };
}

export function toFcEvent(e: CalendarEventDto): object {
  const block = e.block ?? e.areaBlock;
  const movable = block?.movable ?? false;
  // El color viaja como variable CSS (eventDidMount): un rato se pinta suave, como fondo de lo que va dentro.
  const area = !e.block && !!e.areaBlock;
  return {
    id: e.id,
    title: e.title,
    start: e.allDay && e.date ? e.date : e.start,
    end: e.allDay ? undefined : e.end,
    allDay: e.allDay,
    backgroundColor: e.color,
    textColor: area ? 'inherit' : textOn(e.color),
    borderColor: e.color,
    startEditable: movable,
    durationEditable: movable,
    classNames: area ? ['synap-area-block'] : e.block ? ['synap-block', ...(e.block.taskDone ? ['synap-block--done'] : [])] : [],
    extendedProps: { blockId: block?.eventId, ...(area ? { taskColor: e.color } : {}) },
  };
}
