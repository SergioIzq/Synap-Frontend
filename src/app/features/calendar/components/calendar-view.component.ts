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
import { CalendarStore } from '../store/calendar.store';
import { ALL_AREAS, CalendarAreaFilter, CalendarEventDto } from '../services/calendar.models';
import { AreasStore } from '../../areas/store/areas.store';
import { browserTimezone, formatDateTime } from '../../../core/utils/dates';
import { TaskSummary, areaHex, isOverdue, todayIso } from '../../../core/models';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TimeBlockActions } from '../services/time-block-actions.service';
import { TimeBlockDialogComponent } from './time-block-dialog.component';

const MOBILE_BREAKPOINT = 768;

type ViewType = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek';

@Component({
  selector: 'app-calendar-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, FormsModule, MessageModule, RouterLink, SelectModule, SelectButtonModule, SkeletonModule, TimeBlockDialogComponent, ToggleSwitchModule],
  styles: [`
    :host { display: block; }

    /* Ocupa todo el alto del área de contenido (100dvh menos su padding de 2rem arriba y abajo). */
    .page { display: flex; flex-direction: column; gap: 0.85rem; height: calc(100dvh - 4rem); }

    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;

      h2 { margin: 0; font-size: 1.35rem; letter-spacing: -0.02em; color: var(--p-text-color); }
      /* Solo la primera letra: «3 de diciembre de 2026», no «3 De Diciembre De 2026». */
      .range { margin: 0.15rem 0 0; font-size: 0.9rem; color: var(--p-text-muted-color); }
      .range::first-letter { text-transform: uppercase; }
    }

    .sync {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      font-size: 0.8rem;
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
      font-size: 0.8rem;
      color: var(--p-text-color);
      cursor: pointer;
    }

    /*
     * Tareas: elementos de día completo con borde del color de su elemento y fondo suave, para
     * distinguirlos de un evento; las hechas tachadas y las vencidas resaltadas (specs/tareas). Los
     * pinta FullCalendar fuera de la plantilla, de ahí ::ng-deep.
     */
    :host ::ng-deep .synap-task {
      background: color-mix(in srgb, var(--task-color, #64748b) 14%, var(--p-content-background)) !important;
      border: 1px dashed var(--task-color, #64748b) !important;
      border-left: 4px solid var(--task-color, #64748b) !important;
      cursor: pointer;
    }
    :host ::ng-deep .synap-task .fc-event-main,
    :host ::ng-deep .synap-task .fc-event-title,
    :host ::ng-deep .synap-task .fc-list-event-title a { color: var(--p-text-color) !important; }
    :host ::ng-deep .synap-task .fc-event-title::before,
    :host ::ng-deep .synap-task .fc-list-event-title a::before { content: '☐ '; }
    :host ::ng-deep .synap-task--done .fc-event-title,
    :host ::ng-deep .synap-task--done .fc-list-event-title a { text-decoration: line-through; opacity: 0.65; }
    :host ::ng-deep .synap-task--done .fc-event-title::before,
    :host ::ng-deep .synap-task--done .fc-list-event-title a::before { content: '☑ '; }
    :host ::ng-deep .synap-task--recurring .fc-event-title::after,
    :host ::ng-deep .synap-task--recurring .fc-list-event-title a::after { content: ' ↻'; opacity: 0.7; }
    :host ::ng-deep .synap-task--overdue {
      border-color: var(--p-red-500, #ef4444) !important;
      background: color-mix(in srgb, var(--p-red-500, #ef4444) 14%, var(--p-content-background)) !important;
    }
    :host ::ng-deep .synap-task--overdue .fc-event-title,
    :host ::ng-deep .synap-task--overdue .fc-list-event-title a { color: var(--p-red-500, #ef4444) !important; font-weight: 600; }

    /* Bloques de tiempo: además del color de su calendario, un reloj y un borde doble. */
    :host ::ng-deep .synap-block { border-left: 5px double var(--p-text-color) !important; }
    :host ::ng-deep .synap-block .fc-event-title::before,
    :host ::ng-deep .synap-block .fc-list-event-title a::before { content: '⏱ '; }
    :host ::ng-deep .synap-block--done .fc-event-title,
    :host ::ng-deep .synap-block--done .fc-list-event-title a { text-decoration: line-through; opacity: 0.75; }
    :host ::ng-deep .fc-list-event-title { overflow-wrap: anywhere; }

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
      font-size: 0.8rem;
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
      border-radius: var(--p-border-radius, 8px);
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
      h4 { flex: 1; margin: 0.25rem 0 0.5rem; font-size: 1.05rem; }
      .meta { display: flex; align-items: center; gap: 0.4rem; margin: 0 0 0.3rem; font-size: 0.85rem; color: var(--p-text-muted-color); }
      .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.85rem; }
      .desc { font-size: 0.9rem; margin: 0.75rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }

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
          <div class="empty-block no-calendar">
            <i class="pi pi-calendar"></i>
            <h3>No tienes ningún calendario conectado</h3>
            <p>Conecta tu calendario CalDAV y Synap te enseñará aquí tus eventos.</p>
            <p-button label="Conectar en Configuración" icon="pi pi-cog" size="small" routerLink="/app/settings" />
          </div>
        }
      } @else {
        <div class="head">
          <div>
            <h2>Calendario</h2>
            <p class="range">{{ rangeTitle() }}</p>
          </div>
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
        </div>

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
              @if (block.movable) {
                <p-button label="Mover" icon="pi pi-clock" size="small" severity="secondary" [outlined]="true" (onClick)="moveBlock(ev, block.eventId)" />
              }
              @if (!ev.recurring) {
                <p-button label="Quitar" icon="pi pi-trash" size="small" severity="danger" [outlined]="true" (onClick)="removeBlock(ev, block.eventId)" />
              }
            </div>
          }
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

    // Dos fuentes: los eventos de los calendarios y las tareas con fecha límite (design.md D9).
    effect(() => {
      const events = this.store.visibleEvents();
      const tasks = this.store.visibleTasks();
      if (!this.fcReady() || !this.fc) return;
      const today = todayIso();
      this.fc.removeAllEventSources();
      this.fc.addEventSource(events.map(toFcEvent));
      this.fc.addEventSource(tasks.map((task) => toFcTask(task, today)));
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

  protected moveBlock(event: CalendarEventDto, eventId: string): void {
    this.blockDialog().openMove(
      { eventId, calendarName: this.calendarName(event.calendarId), start: event.start, end: event.end },
      event.title,
    );
  }

  protected async removeBlock(event: CalendarEventDto, eventId: string): Promise<void> {
    if (await this.timeBlocks.confirmRemove(eventId, event.title)) this.blocksChanged();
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
  const color = areaHex(task.areaColor) ?? '#64748b';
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

export function toFcEvent(e: CalendarEventDto): object {
  const movable = e.block?.movable ?? false;
  return {
    id: e.id,
    title: e.title,
    start: e.allDay && e.date ? e.date : e.start,
    end: e.allDay ? undefined : e.end,
    allDay: e.allDay,
    backgroundColor: e.color,
    borderColor: e.color,
    startEditable: movable,
    durationEditable: movable,
    classNames: e.block ? ['synap-block', ...(e.block.taskDone ? ['synap-block--done'] : [])] : [],
    extendedProps: { blockId: e.block?.eventId },
  };
}
