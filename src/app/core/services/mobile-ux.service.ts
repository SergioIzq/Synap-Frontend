import { DestroyRef, Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { haptic, isTouch } from '../utils/haptic';

/** Ancho máximo en el que los diálogos son hojas inferiores (coincide con styles.scss). */
const SHEET_MAX_WIDTH = 767;
/** Distancia (px) o velocidad (px/ms) a partir de la que soltar una hoja la cierra. */
const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 0.6;

const FIELD_SELECTOR =
  'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

/** Diálogos y hojas propias (hoja de acciones, «Más»): lo que «Atrás» cierra. */
const SHEET_SELECTOR = '.p-dialog, .synap-sheet';

/**
 * Comportamientos globales para que la web instalada se maneje como una app nativa
 * (specs/experiencia-movil; port de MobileUxService de Kash):
 *  - arrastrar hacia abajo la cabecera de una hoja la cierra;
 *  - el botón o gesto «Atrás» cierra la hoja de arriba en lugar de salir de la pantalla;
 *  - Intro muestra «Siguiente» y salta al siguiente campo; en el último, «Hecho»;
 *  - vibración corta al mostrar avisos de éxito, error o advertencia.
 * Lo inicia el shell una vez; con puntero fino (escritorio) no hace nada.
 */
@Injectable({ providedIn: 'root' })
export class MobileUxService {
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);
  private started = false;

  start(destroyRef: DestroyRef): void {
    if (this.started || typeof window === 'undefined' || !isTouch()) return;
    this.started = true;

    const stops = [this.dragToCloseSheets(), this.enterKeyNext(), this.backClosesSheets(), this.iosViewportGap()];
    const sub = this.messages.messageObserver.subscribe((m) => {
      const severity = (Array.isArray(m) ? m[0] : m)?.severity;
      if (severity === 'success') haptic('success');
      else if (severity === 'error') haptic('error');
      else if (severity === 'warn') haptic('warn');
    });

    destroyRef.onDestroy(() => {
      stops.forEach((stop) => stop());
      sub.unsubscribe();
      this.started = false;
    });
  }

  // ── iOS instalada: hueco bajo la barra inferior ──
  /**
   * En la web instalada de iOS con barra de estado translúcida, el viewport mide menos que la
   * pantalla (le falta la altura de la barra de estado) y `position: fixed; bottom: 0` deja una
   * franja vacía debajo. Se publica esa diferencia en --synap-viewport-gap para que el shell baje
   * la barra hasta el borde. Solo iOS (`navigator.standalone`): en Android la pantalla incluye las
   * barras del sistema y la diferencia no es un hueco.
   */
  private iosViewportGap(): () => void {
    if ((navigator as Navigator & { standalone?: boolean }).standalone !== true) return () => undefined;
    const root = document.documentElement;

    const update = () => {
      const portrait = window.innerHeight >= window.innerWidth;
      const screenHeight = portrait
        ? Math.max(screen.width, screen.height)
        : Math.min(screen.width, screen.height);
      const gap = screenHeight - window.innerHeight;
      // Por encima de ~una barra de estado no es este fallo (teclado, ventana partida…): no se toca.
      root.style.setProperty('--synap-viewport-gap', gap > 0 && gap <= 80 ? `${gap}px` : '0px');
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      root.style.removeProperty('--synap-viewport-gap');
    };
  }

  // ── Hojas inferiores: arrastrar la cabecera hacia abajo para cerrar ──
  private dragToCloseSheets(): () => void {
    let sheet: HTMLElement | null = null;
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0;
    let dy = 0;

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement;
      // Solo desde la cabecera, y no desde sus botones (cerrar…).
      if (!target.closest('.p-dialog-header, .synap-sheet-header') || target.closest('button, a, input')) return;
      sheet = target.closest<HTMLElement>('.p-dialog, .synap-sheet');
      // Los diálogos solo son hojas en móvil; las hojas propias, siempre.
      if (!sheet || (!sheet.matches('.synap-sheet') && window.innerWidth > SHEET_MAX_WIDTH)) {
        sheet = null;
        return;
      }
      startY = lastY = e.touches[0].clientY;
      lastT = e.timeStamp;
      velocity = dy = 0;
      sheet.style.transition = 'none';
    };

    const move = (e: TouchEvent) => {
      if (!sheet) return;
      const y = e.touches[0].clientY;
      const dt = e.timeStamp - lastT;
      if (dt > 0) velocity = (y - lastY) / dt;
      lastY = y;
      lastT = e.timeStamp;
      // Hacia arriba ofrece resistencia en lugar de despegarse del borde.
      dy = Math.max(y - startY, 0) || (y - startY) / 6;
      sheet.style.transform = `translateY(${dy}px)`;
    };

    const end = () => {
      if (!sheet) return;
      const current = sheet;
      sheet = null;
      current.style.transition = '';
      if ((dy > CLOSE_DISTANCE || (dy > 30 && velocity > CLOSE_VELOCITY)) && this.closeSheet(current)) {
        haptic('light');
        // Si no llega a cerrarse, vuelve a su sitio.
        setTimeout(() => current.isConnected && (current.style.transform = ''), 350);
      } else {
        current.style.transform = '';
      }
    };

    const options: AddEventListenerOptions = { passive: true };
    document.addEventListener('touchstart', start, options);
    document.addEventListener('touchmove', move, options);
    document.addEventListener('touchend', end, options);
    document.addEventListener('touchcancel', end, options);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }

  /** Cierra una hoja como lo haría el usuario: su botón de cerrar o, en las hojas propias, tocar fuera. */
  private closeSheet(sheet: HTMLElement): boolean {
    let button: HTMLElement | null;
    if (sheet.matches('.synap-sheet')) {
      button = sheet.previousElementSibling as HTMLElement | null; // .synap-sheet-mask
    } else {
      const marked = sheet.querySelector<HTMLElement>('.p-dialog-close-button');
      button = marked?.matches('button') ? marked : (marked?.querySelector<HTMLElement>('button') ?? null);
    }
    button?.click();
    return !!button;
  }

  // ── Botón «Atrás»: cierra la hoja de arriba ──
  /**
   * Por cada hoja abierta se añade una entrada al historial (misma URL: el router la ignora). «Atrás»
   * consume esa entrada y cierra la hoja de arriba; si se cierra por otro medio, se retira con history.go().
   */
  private backClosesSheets(): () => void {
    let entries = 0; // entradas del historial que corresponden a hojas abiertas
    let ignore = 0; // popstate provocados por nuestro propio history.go()
    let scheduled = false;

    const open = () =>
      Array.from(document.querySelectorAll<HTMLElement>(SHEET_SELECTOR)).filter((el) => el.getClientRects().length > 0);
    const layer = (el: HTMLElement) =>
      Number(getComputedStyle(el.closest<HTMLElement>('.p-dialog-mask') ?? el).zIndex) || 0;

    const sync = () => {
      scheduled = false;
      const n = open().length;
      for (; entries < n; entries++) history.pushState({ synapSheet: true }, '');
      if (entries > n) {
        ignore++;
        history.go(n - entries);
        entries = n;
      }
    };

    const onPop = () => {
      if (ignore) {
        ignore--;
        return;
      }
      if (!entries) return;
      entries--;
      // La de mayor z-index; a igualdad, la última del DOM (sort es estable).
      const top = open()
        .sort((a, b) => layer(a) - layer(b))
        .at(-1);
      if (top) this.closeSheet(top);
    };

    const observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(sync);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', onPop);
    // ponytail: si una hoja se cierra porque se navega a otra pantalla, su entrada se queda en el
    // historial (un «Atrás» de más sin efecto). Retirarla obligaría a deshacer la navegación.
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart && e.navigationTrigger !== 'popstate') entries = 0;
    });

    return () => {
      observer.disconnect();
      window.removeEventListener('popstate', onPop);
      sub.unsubscribe();
    };
  }

  // ── Teclado: «Siguiente» / «Hecho» ──
  private enterKeyNext(): () => void {
    const ATTR = 'data-synap-enter';

    const nextField = (field: HTMLElement): HTMLElement | null => {
      const container = field.closest('form, .p-dialog') ?? field.closest('main');
      if (!container) return null;
      const fields = Array.from(container.querySelectorAll<HTMLElement>(FIELD_SELECTOR)).filter(
        (f) => f.offsetParent !== null,
      );
      const i = fields.indexOf(field);
      return i >= 0 ? (fields[i + 1] ?? null) : null;
    };

    const onFocus = (e: FocusEvent) => {
      const field = e.target as HTMLElement;
      // Solo <input>: en un <textarea> Intro sigue siendo salto de línea.
      if (!(field instanceof HTMLInputElement) || !field.matches(FIELD_SELECTOR)) return;
      // Respeta el enterkeyhint que haya puesto la plantilla.
      if (field.hasAttribute('enterkeyhint') && !field.hasAttribute(ATTR)) return;
      const kind = nextField(field) ? 'next' : field.type === 'search' ? 'search' : 'done';
      field.setAttribute('enterkeyhint', kind);
      field.setAttribute(ATTR, kind);
    };

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const field = e.target as HTMLElement;
      const kind = field.getAttribute(ATTR);
      if (!kind) return;
      // Con un desplegable abierto (autocompletar, fecha…), Intro elige la opción.
      if (field.getAttribute('aria-expanded') === 'true') return;

      if (kind === 'next') {
        const next = nextField(field);
        if (!next) return;
        e.preventDefault();
        next.focus();
      } else if (kind === 'done' && !field.closest('form')) {
        // Fuera de un <form> Intro no hace nada: al menos cierra el teclado.
        field.blur();
      }
    };

    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKeydown);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKeydown);
    };
  }
}
