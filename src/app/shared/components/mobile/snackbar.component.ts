import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, inject, signal } from '@angular/core';
import { MessageService, ToastMessageOptions } from 'primeng/api';

const DEFAULT_LIFE = 3000;
/** Distancia (px) a partir de la que soltar la snackbar la descarta. */
const DISMISS_DISTANCE = 70;

/** Lo que NotificationService.infoWithAction() pone en `data`. */
interface ActionData {
  onAction?: () => void;
  actionLabel?: string;
}

interface Snack {
  id: number;
  message: ToastMessageOptions;
}

const ICONS: Record<string, string> = {
  success: 'pi pi-check-circle',
  info: 'pi pi-info-circle',
  warn: 'pi pi-exclamation-triangle',
  error: 'pi pi-times-circle',
};

/**
 * Snackbar inferior al estilo de Android (specs/experiencia-movil «Avisos como snackbar inferior en
 * móvil»; port de SnackbarComponent de Kash): una a la vez, encima de la barra de pestañas, con la
 * acción del aviso si la tiene. Se desliza para descartarla y se pausa mientras se toca. Recoge todo
 * lo que se envía a MessageService; en táctil app.html no monta los <p-toast>.
 */
@Component({
  selector: 'app-snackbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.bottom]': 'bottom()' },
  template: `
    @if (current(); as s) {
      <div
        [class]="'snackbar snackbar--' + (s.message.severity ?? 'info')"
        [class.snackbar--leaving]="leaving()"
        [attr.role]="s.message.severity === 'error' || s.message.severity === 'warn' ? 'alert' : 'status'"
        aria-live="polite"
        [style.transform]="drag()"
        [style.opacity]="opacity()"
        (pointerdown)="startDrag($event)"
        (pointermove)="moveDrag($event)"
        (pointerup)="release()"
        (pointercancel)="release()"
      >
        <i [class]="'snackbar__icon ' + (s.message.icon || icon(s.message.severity))" aria-hidden="true"></i>
        <div class="snackbar__text">
          @if (s.message.detail && s.message.summary) {
            <span class="snackbar__title">{{ s.message.summary }}</span>
          }
          <span class="snackbar__detail">{{ s.message.detail || s.message.summary }}</span>
        </div>
        @if (action(); as a) {
          <button type="button" class="snackbar__action" (click)="run()">{{ a.actionLabel ?? 'Ver' }}</button>
        }
      </div>
    }
  `,
  styles: [`
    :host {
      position: fixed;
      left: 0;
      right: 0;
      bottom: calc(0.75rem + env(safe-area-inset-bottom));
      transition: bottom 0.22s cubic-bezier(0.2, 0.9, 0.3, 1);
      z-index: 3000;
      display: flex;
      justify-content: center;
      padding: 0 0.75rem;
      pointer-events: none;
    }

    .snackbar {
      pointer-events: auto;
      touch-action: none;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      width: min(34rem, 100%);
      min-height: 3rem;
      padding: 0.625rem 0.5rem 0.625rem 1rem;
      border-radius: 0.875rem;
      background: #27272a;
      color: #f4f4f5;
      box-shadow: 0 6px 20px rgb(0 0 0 / 25%), 0 1px 3px rgb(0 0 0 / 20%);
      transition: transform 0.2s ease, opacity 0.2s ease;
      animation: snackbar-in 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.2);
      user-select: none;
      -webkit-user-select: none;
    }

    .snackbar--leaving { animation: snackbar-out 0.18s ease-in forwards; }

    .snackbar__icon { font-size: var(--synap-text-lg); flex-shrink: 0; }
    .snackbar--success .snackbar__icon { color: #4ade80; }
    .snackbar--info .snackbar__icon { color: #60a5fa; }
    .snackbar--warn .snackbar__icon { color: #fbbf24; }
    .snackbar--error .snackbar__icon { color: #f87171; }

    .snackbar__text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      font-size: var(--synap-text-sm);
      line-height: 1.3;
    }

    .snackbar__title { font-weight: 600; font-size: var(--synap-text-xs); opacity: 0.75; }

    .snackbar__detail {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .snackbar__action {
      flex-shrink: 0;
      min-height: 2.5rem;
      padding: 0 0.75rem;
      border: 0;
      border-radius: 0.5rem;
      background: transparent;
      color: #a5b4fc;
      font: inherit;
      font-weight: 700;
      font-size: var(--synap-text-xs);
      text-transform: uppercase;
      letter-spacing: 0.02em;
      cursor: pointer;
      &:active { background: rgb(255 255 255 / 12%); }
    }

    @keyframes snackbar-in { from { transform: translateY(120%); opacity: 0; } }
    @keyframes snackbar-out { to { transform: translateY(120%); opacity: 0; } }
  `],
})
export class SnackbarComponent {
  private readonly messages = inject(MessageService);
  private readonly document = inject(DOCUMENT);

  protected readonly current = signal<Snack | null>(null);
  protected readonly leaving = signal(false);
  /** Distancia al borde inferior: encima de la barra de pestañas si está visible (null = la del CSS). */
  protected readonly bottom = signal<string | null>(null);
  protected readonly action = computed(() => {
    const data = this.current()?.message.data as ActionData | undefined;
    return data?.onAction ? data : null;
  });

  private readonly dx = signal(0);
  private readonly dy = signal(0);
  protected readonly drag = computed(() =>
    this.dx() || this.dy() ? `translate(${this.dx()}px, ${Math.max(this.dy(), 0)}px)` : null,
  );
  protected readonly opacity = computed(() => (this.dx() ? Math.max(1 - Math.abs(this.dx()) / 200, 0.3) : null));

  private nextId = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watcher: ReturnType<typeof setInterval> | null = null;
  private remaining = 0;
  private timerStart = 0;
  private origin: { x: number; y: number; id: number } | null = null;

  constructor() {
    const subAdd = this.messages.messageObserver.subscribe((m) => {
      const message = Array.isArray(m) ? m.at(-1) : m;
      if (message && (message.summary || message.detail)) this.show(message);
    });
    const subClear = this.messages.clearObserver.subscribe((key) => {
      const current = this.current();
      if (current && (!key || current.message.key === key)) this.hide();
    });

    inject(DestroyRef).onDestroy(() => {
      subAdd.unsubscribe();
      subClear.unsubscribe();
      this.stopTimer();
      this.stopWatching();
    });
  }

  protected icon(severity?: string): string {
    return ICONS[severity ?? 'info'] ?? ICONS['info'];
  }

  protected run(): void {
    this.action()?.onAction?.();
    this.hide();
  }

  // ── Arrastrar para descartar (lateral o hacia abajo) ──
  protected startDrag(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button')) return;
    this.origin = { x: e.clientX, y: e.clientY, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.pause();
  }

  protected moveDrag(e: PointerEvent): void {
    if (!this.origin || e.pointerId !== this.origin.id) return;
    const dx = e.clientX - this.origin.x;
    const dy = e.clientY - this.origin.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      this.dx.set(dx);
      this.dy.set(0);
    } else {
      this.dx.set(0);
      this.dy.set(dy);
    }
  }

  protected release(): void {
    if (!this.origin) return;
    this.origin = null;
    if (Math.abs(this.dx()) > DISMISS_DISTANCE || this.dy() > DISMISS_DISTANCE / 2) this.hide();
    else this.resume();
    this.dx.set(0);
    this.dy.set(0);
  }

  // ── Ciclo de vida de cada aviso ──
  private show(message: ToastMessageOptions): void {
    // Una sola a la vez: la nueva sustituye a la anterior.
    this.stopTimer();
    this.leaving.set(false);
    this.bottom.set(this.computeBottom());
    this.current.set({ id: ++this.nextId, message });
    this.watchPosition();
    if (message.sticky) return;
    this.remaining = message.life ?? DEFAULT_LIFE;
    this.resume();
  }

  /**
   * Encima del teclado si está abierto; si no, encima de la barra de pestañas cuando se ve y no la
   * tapa un diálogo. Se mide: la altura real ya incluye el hueco del indicador de inicio de iOS.
   */
  private computeBottom(): string | null {
    const vv = window.visualViewport;
    const keyboard = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
    if (keyboard > 80) return `${Math.round(keyboard + 12)}px`;

    const bar = this.document.querySelector<HTMLElement>('.bottom-nav');
    if (!bar || getComputedStyle(bar).display === 'none') return null;
    const sheetOpen = Array.from(this.document.querySelectorAll<HTMLElement>('.p-dialog-mask, .synap-sheet-mask')).some(
      (m) => m.getClientRects().length > 0,
    );
    if (sheetOpen) return null;
    const height = bar.getBoundingClientRect().height;
    return height > 0 ? `${Math.round(height + 12)}px` : null;
  }

  /** Mientras se ve, se recoloca si cambia lo de debajo (p. ej. se cierra la hoja que tapaba la barra). */
  private watchPosition(): void {
    this.stopWatching();
    this.watcher = setInterval(() => {
      if (!this.current()) return this.stopWatching();
      const bottom = this.computeBottom();
      if (bottom !== this.bottom()) this.bottom.set(bottom);
    }, 150);
  }

  private stopWatching(): void {
    if (this.watcher) clearInterval(this.watcher);
    this.watcher = null;
  }

  private hide(): void {
    const current = this.current();
    if (!current || this.leaving()) return;
    this.stopTimer();
    this.leaving.set(true);
    setTimeout(() => {
      if (this.current()?.id !== current.id) return;
      this.current.set(null);
      this.leaving.set(false);
      this.stopWatching();
    }, 180);
  }

  private pause(): void {
    if (!this.timer) return;
    this.remaining -= Date.now() - this.timerStart;
    this.stopTimer();
  }

  private resume(): void {
    const current = this.current();
    if (!current || current.message.sticky) return;
    this.stopTimer();
    this.timerStart = Date.now();
    this.timer = setTimeout(() => this.hide(), Math.max(this.remaining, 1200));
  }

  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
