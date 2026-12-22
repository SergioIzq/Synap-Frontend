import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { NotificationService } from '../../../core/services/notification.service';
import { Reminder, ReminderInput, describeRecurrence } from '../../../core/models';
import { formatDateTime } from '../../../core/utils/dates';
import { isHandledGlobally } from '../../../core/utils/http-errors';
import { ReminderFormComponent } from './reminder-form.component';
import { RemindersStore } from '../store/reminders.store';

/**
 * The reminders on one note, shown on the note itself (specs/reminders "Reminders created from a
 * note"). A note can hold more than one at a time, so this lists them all and always offers to add
 * another. Con `taskId` en lugar de `noteId` hace lo mismo en el detalle de una tarea, proponiendo su
 * título como texto (specs/reminders «Recordatorios creados desde una tarea»).
 */
@Component({
  selector: 'app-note-reminders',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [ButtonModule, ReminderFormComponent, RouterLink],
  styles: [`
    section {
      margin-top: 1.25rem;
      padding: 1rem 1.15rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
    }

    h2 { margin: 0 0 0.6rem; font-size: var(--synap-text-sm); }

    ul { list-style: none; margin: 0 0 0.75rem; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }

    li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: var(--synap-text-sm);

      .body { flex: 1; min-width: 0; }
      .text { margin: 0; overflow-wrap: anywhere; }
      .meta { display: block; margin-top: 0.1rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    }

    .empty { margin: 0 0 0.75rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .warning { margin: 0 0 0.75rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
  `],
  template: `
    <section>
      <h2>Recordatorios</h2>

      @if (reminders().length === 0) {
        <p class="empty">{{ taskId() ? 'Ninguno pendiente en esta tarea.' : 'Ninguno en esta nota.' }}</p>
      } @else {
        <ul>
          @for (reminder of reminders(); track reminder.id) {
            <li>
              <div class="body">
                <p class="text">{{ reminder.text }}</p>
                <small class="meta">
                  {{ formatDate(reminder.dueAt) }}
                  @if (reminder.recurrence) {
                    · {{ describe(reminder.recurrence) }}
                  }
                </small>
              </div>
              <p-button
                icon="pi pi-trash"
                size="small"
                severity="danger"
                [text]="true"
                [rounded]="true"
                ariaLabel="Cancelar recordatorio"
                [disabled]="store.saving()"
                (onClick)="cancel(reminder)"
              />
            </li>
          }
        </ul>
      }

      @if (adding()) {
        <app-reminder-form
          [maxTextLength]="store.maxTextLength()"
          [saving]="store.saving()"
          [initialText]="suggestedText()"
          (saved)="create($event)"
          (cancelled)="adding.set(false)"
        />
      } @else {
        <p-button
          icon="pi pi-bell"
          label="Añadir recordatorio"
          size="small"
          severity="secondary"
          [text]="true"
          (onClick)="adding.set(true)"
        />
      }

      @if (reminders().length > 0 && !store.telegramConnected()) {
        <p class="warning">
          No llegarán hasta que conectes Telegram en <a routerLink="/app/settings">Configuración</a>.
        </p>
      }
    </section>
  `,
})
export class NoteRemindersComponent {
  readonly noteId = input<string | null>(null);
  readonly taskId = input<string | null>(null);
  /** Texto propuesto para uno nuevo (el título de la tarea). */
  readonly suggestedText = input('');

  protected readonly store = inject(RemindersStore);
  private readonly notifications = inject(NotificationService);

  protected readonly reminders = signal<Reminder[]>([]);
  protected readonly adding = signal(false);

  constructor() {
    effect(() => {
      const noteId = this.noteId();
      const taskId = this.taskId();
      void this.load(noteId, taskId);
    });
  }

  /** Vuelve a pedir la lista, p. ej. tras completar la tarea, que cancela sus pendientes. */
  reload(): void {
    void this.load(this.noteId(), this.taskId());
  }

  private async load(noteId: string | null, taskId: string | null): Promise<void> {
    if (!noteId && !taskId) return;
    try {
      this.reminders.set(taskId ? await this.store.forTask(taskId) : await this.store.forNote(noteId!));
      // Only for the "connect Telegram" warning; the list itself is the note's own.
      if (!this.store.loaded()) {
        await this.store.refreshTelegram();
      }
    } catch (err) {
      if (!isHandledGlobally(err)) {
        this.reminders.set([]);
      }
    }
  }

  protected async create(input: ReminderInput): Promise<void> {
    await this.run(async () => {
      const link = this.taskId() ? { noteId: null, taskId: this.taskId() } : { noteId: this.noteId() };
      const created = await this.store.create({ ...input, ...link });
      // A note can hold several: the new one joins the list rather than replacing it.
      this.reminders.update((reminders) => [...reminders, created].sort((a, b) => a.dueAt.localeCompare(b.dueAt)));
      this.adding.set(false);
      this.notifications.success('Recordatorio creado');
    });
  }

  protected async cancel(reminder: Reminder): Promise<void> {
    await this.run(async () => {
      await this.store.cancel(reminder.id);
      this.reminders.update((reminders) => reminders.filter((r) => r.id !== reminder.id));
    });
  }

  protected formatDate(value: string): string {
    return formatDateTime(value);
  }

  protected describe(recurrence: string): string {
    return describeRecurrence(recurrence);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (err) {
      if (!isHandledGlobally(err)) {
        this.notifications.error('Error', err instanceof Error ? err.message : 'No se pudo completar la acción.');
      }
    }
  }
}
