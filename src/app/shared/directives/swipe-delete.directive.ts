import { Directive, ElementRef, OnDestroy, inject, output } from '@angular/core';
import { haptic, isTouch } from '../../core/utils/haptic';

/** Parte del ancho de la fila que hay que deslizar para pedir el borrado al soltar. */
const THRESHOLD = 0.4;
/** Movimiento (px) antes de decidir si el gesto es horizontal (deslizar) o vertical (scroll). */
const DECIDE = 10;

/**
 * Deslizar una fila hacia la izquierda para borrarla (specs/experiencia-movil «Deslizar para borrar
 * en las listas»; port de SwipeEliminarDirective de Kash). Detrás aparece un fondo rojo con la
 * papelera; al pasar el umbral vibra y, al soltar, la fila vuelve a su sitio y emite `swipeDelete`
 * para que la página pida la confirmación de siempre. Solo actúa en pantallas táctiles.
 *
 * Uso: <app-note-card [note]="note" (swipeDelete)="confirmDelete(note)" />
 */
@Directive({ selector: '[swipeDelete]', standalone: true })
export class SwipeDeleteDirective implements OnDestroy {
  readonly swipeDelete = output<void>();

  private readonly el = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private readonly cleanup: (() => void)[] = [];

  private bg: HTMLElement | null = null;
  private startX = 0;
  private startY = 0;
  private mode: 'none' | 'deciding' | 'horizontal' | 'vertical' = 'none';
  private past = false;
  private swallowClick = false;

  constructor() {
    if (typeof window === 'undefined' || !isTouch()) return;
    const passive = { passive: true };
    this.el.addEventListener('touchstart', this.start, passive);
    this.el.addEventListener('touchmove', this.move, { passive: false });
    this.el.addEventListener('touchend', this.end, passive);
    this.el.addEventListener('touchcancel', this.cancel, passive);
    // Tras deslizar no debe abrirse la fila por el click que genera el navegador.
    this.el.addEventListener('click', this.click, true);
    this.cleanup.push(() => {
      this.el.removeEventListener('touchstart', this.start);
      this.el.removeEventListener('touchmove', this.move);
      this.el.removeEventListener('touchend', this.end);
      this.el.removeEventListener('touchcancel', this.cancel);
      this.el.removeEventListener('click', this.click, true);
    });
  }

  private readonly start = (e: TouchEvent) => {
    if (e.touches.length !== 1 || (e.target as HTMLElement).closest('button, input, .cdk-drag-handle')) {
      this.mode = 'none';
      return;
    }
    this.startX = e.touches[0].clientX;
    this.startY = e.touches[0].clientY;
    this.past = false;
    this.mode = 'deciding';
  };

  private readonly move = (e: TouchEvent) => {
    if (this.mode === 'none' || this.mode === 'vertical') return;
    const x = e.touches[0].clientX - this.startX;
    const y = e.touches[0].clientY - this.startY;

    if (this.mode === 'deciding') {
      if (Math.abs(x) < DECIDE && Math.abs(y) < DECIDE) return;
      // Solo hacia la izquierda y más horizontal que vertical; si no, es scroll.
      this.mode = x < 0 && Math.abs(x) > Math.abs(y) ? 'horizontal' : 'vertical';
      if (this.mode === 'vertical') return;
      this.prepareBackground();
    }

    e.preventDefault(); // la lista no se desplaza mientras se desliza la fila
    const width = this.el.offsetWidth;
    const dx = Math.min(0, x);
    // Más allá del ancho, resistencia.
    const visible = dx < -width ? -width + (dx + width) / 4 : dx;
    this.el.style.transform = `translateX(${visible}px)`;

    const past = -dx > width * THRESHOLD;
    if (past !== this.past) {
      this.past = past;
      this.bg?.classList.toggle('synap-swipe-ready', past);
      if (past) haptic('light');
    }
  };

  private readonly end = () => {
    if (this.mode !== 'horizontal') {
      this.mode = 'none';
      return;
    }
    this.mode = 'none';
    this.swallowClick = true;
    setTimeout(() => (this.swallowClick = false), 400);
    this.restore();
    if (this.past) this.swipeDelete.emit();
  };

  private readonly cancel = () => {
    if (this.mode === 'horizontal') this.restore();
    this.mode = 'none';
  };

  private readonly click = (e: MouseEvent) => {
    if (!this.swallowClick) return;
    e.stopPropagation();
    e.preventDefault();
  };

  private prepareBackground(): void {
    if (this.bg) return;
    const parent = this.el.parentElement;
    if (!parent) return;
    // El fondo va justo detrás de la fila (mismo hueco), sin tocar la plantilla.
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    const bg = document.createElement('div');
    bg.className = 'synap-swipe-bg';
    bg.setAttribute('aria-hidden', 'true');
    bg.innerHTML = '<i class="pi pi-trash"></i><span>Eliminar</span>';
    bg.style.top = `${this.el.offsetTop}px`;
    bg.style.height = `${this.el.offsetHeight}px`;
    bg.style.left = `${this.el.offsetLeft}px`;
    bg.style.width = `${this.el.offsetWidth}px`;
    parent.insertBefore(bg, this.el);
    this.bg = bg;

    // La fila tapa el fondo rojo mientras se desliza: toma el color del primer contenedor opaco.
    this.el.style.background = opaqueBackground(this.el);
    this.el.style.position = 'relative';
    this.el.style.transition = 'none';
  }

  private restore(): void {
    this.el.style.transition = 'transform 200ms ease-out';
    this.el.style.transform = '';
    const bg = this.bg;
    this.bg = null;
    setTimeout(() => {
      bg?.remove();
      if (!this.bg) {
        this.el.style.transition = '';
        this.el.style.background = '';
        this.el.style.position = '';
      }
    }, 220);
  }

  ngOnDestroy(): void {
    this.cleanup.forEach((fn) => fn());
    this.bg?.remove();
  }
}

function opaqueBackground(from: HTMLElement | null): string {
  for (let el = from; el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return 'var(--p-content-background)';
}
