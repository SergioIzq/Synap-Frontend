import { DestroyRef, Injectable, inject, signal } from '@angular/core';

type Reload = () => unknown;

/**
 * Recarga de la pantalla visible para «arrastrar para recargar» (specs/experiencia-movil; port de
 * Kash). Cada página que lo admite registra su recarga con `onPullToRefresh(() => …)` y el
 * indicador del shell la ejecuta al tirar hacia abajo desde el principio del contenido.
 */
@Injectable({ providedIn: 'root' })
export class PullToRefreshService {
  private readonly stack = signal<Reload[]>([]);

  readonly available = () => this.stack().length > 0;

  register(fn: Reload): () => void {
    this.stack.update((s) => [...s, fn]);
    return () => this.stack.update((s) => s.filter((f) => f !== fn));
  }

  /** Ejecuta la recarga de la última pantalla registrada (la que está a la vista). */
  async reload(): Promise<void> {
    const fn = this.stack().at(-1);
    if (fn) await fn();
  }
}

/** Registra la recarga mientras la página esté a la vista. Llamar en un contexto de inyección. */
export function onPullToRefresh(fn: Reload): void {
  const unregister = inject(PullToRefreshService).register(fn);
  inject(DestroyRef).onDestroy(unregister);
}
