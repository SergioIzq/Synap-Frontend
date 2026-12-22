import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { PullToRefreshService } from '../../../core/services/pull-to-refresh.service';
import { haptic, isStandalone, isTouch } from '../../../core/utils/haptic';

/** Distancia (px, ya amortiguada) a partir de la que soltar recarga. */
const THRESHOLD = 70;
const MAX = 110;
/** Tiempo mínimo girando, para que la recarga se perciba aunque la respuesta sea inmediata. */
const MIN_MS = 600;

/**
 * Indicador de «arrastrar para recargar» para la app instalada, donde el navegador no ofrece el
 * suyo (specs/experiencia-movil; port de Kash). En una pestaña normal no se activa para no duplicar
 * el gesto nativo. El contenido se desplaza dentro de <main>, no en la ventana.
 */
@Component({
  selector: 'app-pull-to-refresh',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ptr"
      [class.ptr--ready]="distance() >= threshold"
      [class.ptr--loading]="loading()"
      [class.ptr--releasing]="!dragging()"
      [style.transform]="'translate(-50%, ' + (loading() ? threshold : distance()) + 'px)'"
      [style.opacity]="loading() ? 1 : distance() / threshold"
      role="status"
      [attr.aria-hidden]="!loading()"
    >
      <i class="pi" [class.pi-arrow-down]="!loading()" [class.pi-spinner]="loading()" [class.pi-spin]="loading()"
        [style.transform]="loading() ? null : 'rotate(' + (distance() >= threshold ? 180 : 0) + 'deg)'"></i>
      <span class="sr-only">{{ loading() ? 'Actualizando…' : '' }}</span>
    </div>
  `,
  styles: [`
    .ptr {
      position: fixed;
      top: calc(var(--synap-mobile-header-h) + env(safe-area-inset-top) - 2.75rem);
      left: 50%;
      z-index: 90; /* por debajo de la cabecera: sale de detrás de ella */
      display: grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: 50%;
      color: var(--p-primary-color);
      background: var(--p-content-background);
      box-shadow: 0 4px 14px rgb(15 23 42 / 15%);
      opacity: 0;
      pointer-events: none;

      i { font-size: var(--synap-text-lg); transition: transform 0.2s ease-out; }

      &.ptr--releasing { transition: transform 250ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 250ms ease-out; }
      &.ptr--ready, &.ptr--loading { color: #fff; background: var(--p-primary-color); }
    }

    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `],
})
export class PullToRefreshComponent {
  private readonly ptr = inject(PullToRefreshService);
  protected readonly threshold = THRESHOLD;
  protected readonly distance = signal(0);
  protected readonly loading = signal(false);
  protected readonly dragging = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (typeof window === 'undefined' || !isStandalone() || !isTouch()) return;

    let startY: number | null = null;
    let notified = false;

    const canStart = (target: EventTarget | null): boolean => {
      if (this.loading() || !this.ptr.available()) return false;
      // Nada por encima de la página (diálogos, hojas, desplegables).
      if (document.querySelector('.p-dialog-mask, .synap-sheet-mask, .p-overlay-mask')) return false;
      // Ni dentro de algo desplazado (incluido el propio <main>).
      for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
        if (el.scrollTop > 0) return false;
      }
      return true;
    };

    const start = (e: TouchEvent) => {
      startY = e.touches.length === 1 && canStart(e.target) ? e.touches[0].clientY : null;
      notified = false;
    };

    const move = (e: TouchEvent) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 0) {
        if (this.distance()) this.distance.set(0);
        return;
      }
      // Resistencia progresiva, como en iOS y Android.
      const d = Math.min(MAX, dy * 0.45);
      if (d >= THRESHOLD && !notified) {
        notified = true;
        haptic('light');
      } else if (d < THRESHOLD) {
        notified = false;
      }
      this.dragging.set(true);
      this.distance.set(d);
    };

    const end = () => {
      if (startY === null) return;
      startY = null;
      const reload = this.distance() >= THRESHOLD;
      this.dragging.set(false);
      this.distance.set(0);
      if (reload) void this.run();
    };

    const passive: AddEventListenerOptions = { passive: true };
    document.addEventListener('touchstart', start, passive);
    document.addEventListener('touchmove', move, passive);
    document.addEventListener('touchend', end, passive);
    document.addEventListener('touchcancel', end, passive);
    destroyRef.onDestroy(() => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    });
  }

  private async run(): Promise<void> {
    this.loading.set(true);
    const started = Date.now();
    try {
      await this.ptr.reload();
    } catch {
      // Cada store ya avisa de sus errores.
    } finally {
      setTimeout(() => this.loading.set(false), Math.max(MIN_MS - (Date.now() - started), 0));
    }
  }
}
