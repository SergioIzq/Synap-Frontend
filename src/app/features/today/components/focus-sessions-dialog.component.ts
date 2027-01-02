import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TodaySession, focusLabel } from '../../../core/models';
import { FocusStore } from '../../../core/stores/focus.store';
import { FocusReturn } from '../../../core/utils/focus-return';
import { parseApiDate } from '../../../core/utils/dates';
import { clock } from '../day-thread';

/** Los pomodoros de un elemento de la línea de «Hoy» (specs/vista-hoy «Descartar una sesión desde Hoy»). */
@Component({
  selector: 'app-focus-sessions-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DialogModule, RouterLink],
  styles: [`
    p { margin: 0 0 0.75rem; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; align-items: center; gap: 0.75rem; padding: 0.4rem 0; border-top: 1px solid var(--p-content-border-color); }
    li > span { flex: 1; min-width: 0; }
    small { display: block; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
  `],
  template: `
    <p-dialog header="Tiempo dedicado" [visible]="sessions().length > 0" (visibleChange)="$event || close()" (onHide)="focusReturn.restore()" [modal]="true" [dismissableMask]="true"
      [draggable]="false" [style]="{ width: 'min(440px, calc(100vw - 2rem))' }">
      @if (sessions()[0]; as first) {
        <p>
          @if (first.taskId) {
            <a [routerLink]="['/app/tareas', first.taskId]">{{ first.taskTitle }}</a> en
          }
          <a [routerLink]="['/app/ambitos', first.areaId]">{{ first.areaName }}</a>
        </p>
        <ul>
          @for (session of sessions(); track session.id) {
            <li>
              <span>{{ time(session) }}<small>{{ label(session.workedSeconds) }}, {{ session.complete ? 'completo' : 'interrumpido' }}</small></span>
              <p-button label="Descartar" icon="pi pi-trash" size="small" severity="danger" [text]="true" [ariaLabel]="'Descartar el de ' + time(session)"
                [disabled]="store.busy()" (onClick)="confirmDiscard(session)" />
            </li>
          }
        </ul>
      }
    </p-dialog>
  `,
})
export class FocusSessionsDialogComponent {
  protected readonly store = inject(FocusStore);
  private readonly confirmation = inject(ConfirmationService);

  /** Todas las del día: al descartar una, la lista se actualiza con ellas. */
  readonly all = input.required<readonly TodaySession[]>();
  private readonly ids = signal<ReadonlySet<string>>(new Set());

  protected readonly sessions = computed(() => this.all().filter((session) => this.ids().has(session.id)));
  protected readonly label = focusLabel;
  protected readonly focusReturn = new FocusReturn();

  open(sessions: readonly TodaySession[]): void {
    this.focusReturn.remember();
    this.ids.set(new Set(sessions.map((session) => session.id)));
  }

  protected close(): void {
    this.ids.set(new Set());
  }

  protected time(session: TodaySession): string {
    return `${clock(parseApiDate(session.startUtc))} a ${clock(parseApiDate(session.endUtc))}`;
  }

  protected confirmDiscard(session: TodaySession): void {
    this.confirmation.confirm({
      header: 'Descartar pomodoro',
      message: `Se borrarán los ${focusLabel(session.workedSeconds)} de ${this.time(session)} y dejarán de contar. ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Descartar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.store.discard(session.id),
    });
  }
}
