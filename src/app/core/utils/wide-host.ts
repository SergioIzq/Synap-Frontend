import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';

/**
 * Indica si el propio componente mide al menos `minWidth` px de ancho (aprovechar-ancho-escritorio
 * D5). Sirve a las páginas que en escritorio sacan bloques a una columna lateral: una container
 * query no puede mover marcado sin cambiar el orden de lectura en móvil. Sin ResizeObserver (tests),
 * se queda en estrecho.
 */
export function wideHost(minWidth: number): Signal<boolean> {
  const wide = signal(false);
  const host = inject(ElementRef<HTMLElement>);
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => wide.set(entry.contentRect.width >= minWidth));
    observer.observe(host.nativeElement);
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return wide.asReadonly();
}
