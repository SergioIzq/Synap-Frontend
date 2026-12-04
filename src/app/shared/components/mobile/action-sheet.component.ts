import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, HostListener, effect, inject, signal, viewChild } from '@angular/core';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { haptic } from '../../../core/utils/haptic';

/**
 * Confirmaciones en pantallas táctiles como hoja de acciones (specs/experiencia-movil «Confirmaciones
 * como hoja de acciones»; port de HojaAccionesComponent de Kash). Escucha el ConfirmationService
 * global, así que las páginas siguen llamando a `confirm()` como siempre; en táctil app.html no monta
 * <p-confirmdialog>. Tocar fuera, Escape o «Atrás» cancela.
 */
@Component({
  selector: 'app-action-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (current(); as c) {
      <div class="synap-sheet-mask" (click)="cancel()"></div>
      <div #sheet class="synap-sheet" role="alertdialog" aria-modal="true"
        aria-labelledby="synap-sheet-title" aria-describedby="synap-sheet-message" tabindex="-1">
        <div class="synap-sheet-group">
          <div class="synap-sheet-header">
            @if (c.header) {
              <div id="synap-sheet-title" class="synap-sheet-title">{{ c.header }}</div>
            }
            @if (c.message) {
              <div id="synap-sheet-message" class="synap-sheet-message">{{ c.message }}</div>
            }
          </div>
          @if (c.acceptVisible !== false) {
            <button type="button" class="synap-sheet-button" [class.synap-sheet-danger]="destructive()" (click)="accept()">
              {{ c.acceptLabel || 'Aceptar' }}
            </button>
          }
        </div>
        @if (c.rejectVisible !== false) {
          <button type="button" class="synap-sheet-button synap-sheet-cancel" (click)="cancel()">
            {{ c.rejectLabel || 'Cancelar' }}
          </button>
        }
      </div>
    }
  `,
})
export class ActionSheetComponent {
  private readonly confirmation = inject(ConfirmationService);
  private readonly document = inject(DOCUMENT);
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  private focusedBefore: HTMLElement | null = null;

  protected readonly current = signal<Confirmation | null>(null);
  protected readonly destructive = signal(false);

  constructor() {
    const sub = this.confirmation.requireConfirmation$.subscribe((c) => {
      this.current.set(c);
      this.destructive.set(isDestructive(c));
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());

    effect(() => {
      const sheet = this.sheet()?.nativeElement;
      if (!this.current() || !sheet) return;
      this.focusedBefore ??= this.document.activeElement as HTMLElement | null;
      // Quita el teclado si estaba abierto y deja el foco en la hoja para los lectores de pantalla.
      sheet.focus({ preventScroll: true });
      // Vibrar en cada confirmación cansa: solo cuando se va a borrar o descartar algo.
      if (this.destructive()) haptic('warn');
    });
  }

  protected accept(): void {
    haptic('light');
    this.close(true);
  }

  @HostListener('document:keydown.escape')
  protected cancel(): void {
    if (this.current()) this.close(false);
  }

  private close(accepted: boolean): void {
    const c = this.current();
    const previous = this.focusedBefore;
    this.focusedBefore = null;
    this.current.set(null);
    if (accepted) c?.accept?.();
    else {
      c?.reject?.();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    }
  }
}

function isDestructive(c: Confirmation | null): boolean {
  if (!c) return false;
  const props = c.acceptButtonProps as { severity?: string } | undefined;
  return props?.severity === 'danger' || /danger/.test(c.acceptButtonStyleClass ?? '');
}
