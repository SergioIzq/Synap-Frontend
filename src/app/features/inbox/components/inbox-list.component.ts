import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import {
  INBOX_ORIGIN_LABELS,
  InboxEntry,
  inboxEntryIcon,
  inboxEntryLabel,
  inboxEntryLink,
} from '../../../core/models';
import { parseApiDate } from '../../../core/utils/dates';
import { AreaPickerComponent } from '../../areas/components/area-picker.component';
import { AreasStore } from '../../areas/store/areas.store';
import { InboxStore } from '../store/inbox.store';

/** Qué se está eligiendo en una entrada: su elemento o el de la tarea en que se convierte. */
interface Choosing {
  id: string;
  mode: 'area' | 'task';
}

/**
 * Las entradas de la bandeja con sus acciones (specs/bandeja «Procesar una entrada»): procesada,
 * elemento, convertir en tarea (solo notas) y borrar. La usan la página «Bandeja» y el primer paso
 * de la revisión semanal; lee y actúa sobre {@link InboxStore}.
 */
@Component({
  selector: 'app-inbox-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AreaPickerComponent, ButtonModule, RouterLink],
  styles: [`
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    li {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
    }
    .line { display: flex; align-items: center; gap: 0.6rem; }
    .line > i { color: var(--p-text-muted-color); }
    .body { flex: 1; min-width: 0; }
    a.title { color: inherit; text-decoration: none; font-size: var(--synap-text-sm); overflow-wrap: anywhere; }
    a.title:hover { text-decoration: underline; }
    .meta { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 0.2rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .actions { display: flex; flex-shrink: 0; }
    .choose { display: flex; gap: 0.5rem; align-items: center; }
    .choose app-area-picker { flex: 1; }
    .empty {
      padding: 2rem 1rem;
      text-align: center;
      color: var(--p-text-muted-color);
      border: 1px dashed var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
    }
    .empty i { font-size: var(--synap-text-xl); display: block; margin-bottom: 0.5rem; }
    .empty p { margin: 0; }
  `],
  template: `
    @if (store.items().length === 0) {
      <div class="empty">
        <i class="pi pi-inbox"></i>
        <p>No hay nada pendiente en la bandeja.</p>
      </div>
    } @else {
      <ul>
        @for (entry of store.items(); track entry.id) {
          <li>
            <div class="line">
              <i [class]="icon(entry)" aria-hidden="true"></i>
              <div class="body">
                <a class="title" [routerLink]="link(entry)">{{ label(entry) }}</a>
                <div class="meta">
                  <span>{{ entry.kind === 'task' ? 'Tarea' : 'Nota' }}</span>
                  <span>{{ entry.areaPath ?? 'Sin elemento' }}</span>
                  <span>Desde {{ origin(entry) }}</span>
                  <span>{{ age(entry) }}</span>
                </div>
              </div>
              <div class="actions">
                <p-button icon="pi pi-check" size="small" [text]="true" [rounded]="true"
                  ariaLabel="Marcar como procesada" title="Marcar como procesada"
                  [disabled]="store.busy().has(entry.id)" (onClick)="store.processed(entry)" />
                <p-button icon="pi pi-folder" size="small" severity="secondary" [text]="true" [rounded]="true"
                  ariaLabel="Poner en un elemento" title="Poner en un elemento"
                  [disabled]="store.busy().has(entry.id)" (onClick)="choose(entry, 'area')" />
                @if (entry.kind === 'note') {
                  <p-button icon="pi pi-check-square" size="small" severity="secondary" [text]="true" [rounded]="true"
                    ariaLabel="Convertir en tarea" title="Convertir en tarea"
                    [disabled]="store.busy().has(entry.id)" (onClick)="choose(entry, 'task')" />
                }
                <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [rounded]="true"
                  ariaLabel="Borrar" title="Borrar"
                  [disabled]="store.busy().has(entry.id)" (onClick)="confirmRemove(entry)" />
              </div>
            </div>
            @if (choosing()?.id === entry.id) {
              <div class="choose">
                <app-area-picker
                  [options]="areas.options()"
                  [(value)]="target"
                  [clearable]="entry.kind === 'note' && choosing()?.mode === 'area'"
                  [placeholder]="entry.kind === 'note' && choosing()?.mode === 'area' ? 'Sin elemento' : 'Elige un elemento'"
                  [ariaLabel]="choosing()?.mode === 'task' ? 'Elemento de la tarea' : 'Elemento'"
                  size="small"
                />
                <p-button [label]="choosing()?.mode === 'task' ? 'Crear tarea' : 'Guardar'" size="small"
                  [disabled]="store.busy().has(entry.id) || (!target() && (entry.kind === 'task' || choosing()?.mode === 'task'))"
                  (onClick)="apply(entry)" />
                <p-button label="Cancelar" size="small" severity="secondary" [text]="true" (onClick)="choosing.set(null)" />
              </div>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class InboxListComponent {
  protected readonly store = inject(InboxStore);
  protected readonly areas = inject(AreasStore);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly choosing = signal<Choosing | null>(null);
  protected readonly target = signal<string | null>(null);

  constructor() {
    void this.areas.ensureLoaded();
  }

  protected choose(entry: InboxEntry, mode: Choosing['mode']): void {
    this.target.set(null);
    this.choosing.set({ id: entry.id, mode });
  }

  protected async apply(entry: InboxEntry): Promise<void> {
    const mode = this.choosing()?.mode;
    const area = this.target();
    const done = mode === 'task' && area ? await this.store.toTask(entry, area) : await this.store.setArea(entry, area);
    if (done) this.choosing.set(null);
  }

  protected confirmRemove(entry: InboxEntry): void {
    this.confirmation.confirm({
      header: entry.kind === 'task' ? 'Borrar tarea' : 'Borrar nota',
      message: `«${inboxEntryLabel(entry)}» se borrará definitivamente. ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Borrar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.store.remove(entry),
    });
  }

  protected label(entry: InboxEntry): string {
    return inboxEntryLabel(entry);
  }

  protected icon(entry: InboxEntry): string {
    return inboxEntryIcon(entry);
  }

  protected link(entry: InboxEntry): string[] {
    return inboxEntryLink(entry);
  }

  protected origin(entry: InboxEntry): string {
    return INBOX_ORIGIN_LABELS[entry.origin];
  }

  /** «Hoy», «Ayer» o «Hace N días». */
  protected age(entry: InboxEntry): string {
    const captured = parseApiDate(entry.capturedAt);
    const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOf(new Date()) - startOf(captured)) / 86_400_000);
    return days <= 0 ? 'Hoy' : days === 1 ? 'Ayer' : `Hace ${days} días`;
  }
}
