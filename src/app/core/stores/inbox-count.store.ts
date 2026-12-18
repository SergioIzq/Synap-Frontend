import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { InboxService } from '../services/api/inbox.service';

/**
 * El número de entradas de la bandeja que enseña la navegación (specs/bandeja «[FRONT] Página
 * Bandeja», bandeja-y-revision-semanal D6). Se refresca al arrancar, al volver a la pestaña y tras
 * cada acción de la bandeja o de la revisión; sin tiempo real: una captura que llega con la web
 * abierta se ve al volver a la pestaña.
 */
@Injectable({ providedIn: 'root' })
export class InboxCountStore {
  private readonly service = inject(InboxService);
  private readonly _count = signal(0);

  readonly count = this._count.asReadonly();

  async refresh(): Promise<void> {
    try {
      this._count.set(await firstValueFrom(this.service.count()));
    } catch {
      // Un contador que no se pudo leer conserva el último valor; los errores ya los anuncia el interceptor.
    }
  }

  /** Tras procesar una entrada, sin esperar a la siguiente lectura. */
  set(count: number): void {
    this._count.set(Math.max(0, count));
  }

  reset(): void {
    this._count.set(0);
  }
}
