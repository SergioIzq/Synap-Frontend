import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { NotificationService } from '../../../core/services/notification.service';
import { apiErrorMessage, isHandledGlobally } from '../../../core/utils/http-errors';
import { CalendarService } from './calendar.service';

/** Lo que el detalle de una tarea y la vista «Calendario» hacen igual con un bloque de tiempo. */
@Injectable({ providedIn: 'root' })
export class TimeBlockActions {
  private readonly service = inject(CalendarService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);

  /** Mueve sin preguntar (al soltar un bloque arrastrado); si falla, dice por qué y devuelve false. */
  async move(eventId: string, start: Date, end: Date): Promise<boolean> {
    try {
      await firstValueFrom(this.service.moveBlock(eventId, start, end));
      return true;
    } catch (err) {
      this.report(err, 'No se pudo mover el bloque.');
      return false;
    }
  }

  /** Se resuelve cuando hay que releer los bloques: tras quitarlo o tras un fallo, que puede haberlos cambiado. */
  confirmRemove(eventId: string, title: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.confirmation.confirm({
        header: 'Quitar tiempo reservado',
        message: `El evento «${title}» se borrará de tu calendario. La tarea no cambia. ¿Continuar?`,
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: 'Quitar',
        rejectLabel: 'Cancelar',
        acceptButtonProps: { severity: 'danger' },
        rejectButtonProps: { severity: 'secondary', text: true },
        reject: () => resolve(false),
        accept: async () => {
          try {
            await firstValueFrom(this.service.removeBlock(eventId));
            this.notifications.success('Tiempo reservado quitado');
          } catch (err) {
            this.report(err, 'No se pudo quitar el bloque.');
          }
          resolve(true);
        },
      });
    });
  }

  /** Lo que añade la confirmación de borrar una tarea cuando le quedan bloques; vacío si no hay. */
  async deleteTaskWarning(taskId: string): Promise<string> {
    try {
      const now = new Date().toISOString();
      const upcoming = (await firstValueFrom(this.service.listBlocks(taskId))).filter((b) => b.end > now).length;
      if (upcoming === 0) return '';
      return upcoming === 1
        ? ' El tiempo que tiene reservado seguirá en tu calendario.'
        : ` Los ${upcoming} ratos que tiene reservados seguirán en tu calendario.`;
    } catch {
      // Es solo un aviso: no impide borrar.
      return '';
    }
  }

  private report(err: unknown, fallback: string): void {
    if (!isHandledGlobally(err)) this.notifications.error(apiErrorMessage(err, fallback));
  }
}
