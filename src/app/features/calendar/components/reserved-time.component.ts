import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { apiErrorMessage } from '../../../core/utils/http-errors';
import { TimeBlock } from '../services/calendar.models';
import { CalendarService } from '../services/calendar.service';
import { TimeBlockActions } from '../services/time-block-actions.service';
import { CalendarStore } from '../store/calendar.store';
import { TimeBlockDialogComponent } from './time-block-dialog.component';

/**
 * «Tiempo reservado» de una tarea o, sin `taskId`, de un elemento (specs/bloques-de-tiempo y specs/ambitos).
 * Se pide aparte: si falla, el resto de la página se ve igual.
 */
@Component({
  selector: 'app-reserved-time',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, RouterLink, TimeBlockDialogComponent],
  styles: [`
    :host { display: block; }
    :host(.boxed) section {
      margin-top: 1.25rem;
      padding: 1rem 1.15rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
    }
    h2 { margin: 0 0 0.6rem; font-size: var(--synap-text-lg); }
    :host(.boxed) h2 { font-size: var(--synap-text-sm); }
    ul { list-style: none; margin: 0 0 0.75rem; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    li { display: flex; align-items: center; gap: 0.25rem; font-size: var(--synap-text-sm); }
    li.past .body { opacity: 0.6; }
    .body { flex: 1; min-width: 0; }
    .when { margin: 0; }
    .when::first-letter { text-transform: uppercase; }
    .meta { display: block; margin-top: 0.1rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); overflow-wrap: anywhere; }
    .dot { display: inline-block; width: 0.55rem; height: 0.55rem; border-radius: 50%; }
    .muted { margin: 0 0 0.75rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .muted:last-child { margin-bottom: 0; }
  `],
  template: `
    <section>
      <h2>Tiempo reservado</h2>

      @if (blocks().length > 0) {
        <ul>
          @for (block of blocks(); track block.eventId) {
            <li [class.past]="isPast(block)">
              <div class="body">
                <p class="when">{{ when(block) }}</p>
                <small class="meta">
                  <span class="dot" [style.background]="block.color" aria-hidden="true"></span>
                  {{ block.calendarName }}@if (isPast(block)) { · ya pasado }@if (block.recurring) { · se repite: cámbialo en tu calendario }
                </small>
              </div>
              @if (block.movable) {
                <p-button icon="pi pi-clock" size="small" severity="secondary" [text]="true" [rounded]="true" [ariaLabel]="'Mover ' + when(block)" (onClick)="move(dialog, block)" />
              }
              @if (!block.recurring) {
                <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [rounded]="true" [ariaLabel]="'Quitar ' + when(block)" (onClick)="remove(block)" />
              }
            </li>
          }
        </ul>
      }

      @if (error(); as message) {
        <p class="muted" role="alert">{{ message }}</p>
      } @else if (ready()) {
        @if (!canReserve()) {
          <p class="muted">Para reservar tiempo, conecta o activa un calendario en <a routerLink="/app/settings">Configuración</a>.</p>
        } @else {
          @if (blocks().length === 0) {
            <p class="muted">{{ taskId() ? 'Ninguno para esta tarea.' : 'Ninguno para este elemento.' }}</p>
          }
          @if (!closed()) {
            <p-button icon="pi pi-calendar-plus" label="Reservar tiempo" size="small" severity="secondary" [text]="true" (onClick)="reserve(dialog)" />
          }
        }
      }

      <app-time-block-dialog #dialog (changed)="reload()" />
    </section>
  `,
})
export class ReservedTimeComponent {
  readonly areaId = input.required<string>();
  /** Con tarea, los bloques son los de la tarea. */
  readonly taskId = input<string | null>(null);
  /** El título de la tarea o el nombre del elemento. */
  readonly title = input.required<string>();
  /** Lo que se propone al reservar; null si la tarea no está estimada. */
  readonly estimatedMinutes = input<number | null>(null);
  /** La guardada, «yyyy-MM-dd»; null sin fecha límite. */
  readonly dueDate = input<string | null>(null);
  /** En una tarea hecha o un elemento archivado se ven los bloques, pero no se reservan más. */
  readonly closed = input(false);

  /** Se ha reservado, movido o quitado algo. */
  readonly changed = output<void>();

  private readonly service = inject(CalendarService);
  private readonly calendars = inject(CalendarStore);
  private readonly actions = inject(TimeBlockActions);

  protected readonly blocks = signal<TimeBlock[]>([]);
  protected readonly ready = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canReserve = computed(() => this.calendars.calendars().some((c) => c.enabled));

  private loaded = '';

  constructor() {
    effect(() => void this.load(this.taskId(), this.areaId()));
  }

  protected reload(): void {
    void this.load(this.taskId(), this.areaId());
    this.changed.emit();
  }

  private async load(taskId: string | null, areaId: string): Promise<void> {
    const key = taskId ?? areaId;
    // Al cambiar de tarea o de elemento no se quedan a la vista los ratos del anterior.
    if (key !== this.loaded) {
      this.blocks.set([]);
      this.ready.set(false);
      this.error.set(null);
    }
    this.loaded = key;
    try {
      const list = taskId ? this.service.listBlocks(taskId) : this.service.listAreaBlocks(areaId);
      const [blocks] = await Promise.all([firstValueFrom(list), this.calendars.loadCalendars()]);
      if (key !== this.loaded) return;
      this.blocks.set(blocks);
      this.error.set(this.calendars.error());
      this.ready.set(true);
    } catch (err) {
      if (key === this.loaded) this.error.set(apiErrorMessage(err, 'No se pudo cargar el tiempo reservado.'));
    }
  }

  protected reserve(dialog: TimeBlockDialogComponent): void {
    const taskId = this.taskId();
    if (!taskId) return dialog.openReserveArea({ id: this.areaId(), name: this.title() });
    dialog.openReserve({
      id: taskId, title: this.title(), areaId: this.areaId(), estimatedMinutes: this.estimatedMinutes(), dueDate: this.dueDate(),
    });
  }

  protected move(dialog: TimeBlockDialogComponent, block: TimeBlock): void {
    dialog.openMove(block, this.title(), this.taskId() ? { areaId: this.areaId(), dueDate: this.dueDate() } : null);
  }

  protected async remove(block: TimeBlock): Promise<void> {
    if (await this.actions.confirmRemove(block.eventId, this.title(), this.taskId() ? 'task' : 'area')) this.reload();
  }

  protected isPast(block: TimeBlock): boolean {
    return Date.parse(block.end) <= Date.now();
  }

  /** «jue, 14 ene, 10:00 – 11:30»; con el año solo si no es el actual. */
  protected when(block: TimeBlock): string {
    const start = new Date(block.start);
    const year = start.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
    const day = start.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year });
    if (block.allDay) return `${day}, todo el día`;
    const time = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    return `${day}, ${time(block.start)} – ${time(block.end)}`;
  }
}
