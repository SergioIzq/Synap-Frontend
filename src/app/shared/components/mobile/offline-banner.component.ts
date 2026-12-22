import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';

/**
 * Banner fijo bajo la zona segura mientras no hay red (specs/experiencia-movil «Estado sin conexión
 * visible»; port de Kash). Sustituye al aviso de error por cada petición: el interceptor de errores
 * no avisa de los fallos de red cuando el navegador ya sabe que está sin conexión.
 */
@Component({
  selector: 'app-offline-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (offline()) {
      <div class="offline" role="status" aria-live="polite">
        <i class="pi pi-wifi" aria-hidden="true"></i>
        <span>Sin conexión. Los cambios no se guardarán hasta que vuelvas a tener red.</span>
      </div>
    }
  `,
  styles: [`
    .offline {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 2600;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      padding: calc(0.45rem + env(safe-area-inset-top)) 1rem 0.45rem;
      background: #b45309;
      color: #fff;
      font-size: var(--synap-text-xs);
      font-weight: 600;
      text-align: center;
      box-shadow: 0 2px 8px rgb(0 0 0 / 20%);
      animation: offline-in 0.2s ease-out;
    }

    @keyframes offline-in { from { transform: translateY(-100%); } }
  `],
})
export class OfflineBannerComponent {
  protected readonly offline = signal(typeof navigator !== 'undefined' && navigator.onLine === false);

  constructor() {
    if (typeof window === 'undefined') return;
    const update = () => this.offline.set(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    });
  }
}
