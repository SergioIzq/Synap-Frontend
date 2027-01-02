/** Devuelve el foco del teclado a quien abrió un diálogo, que al cerrarse lo deja en la nada. */
export class FocusReturn {
  private opener: HTMLElement | null = null;

  remember(): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  restore(): void {
    const active = document.activeElement;
    // Al avisar del cierre, el diálogo puede seguir un momento en la página con el foco dentro.
    const lost = !active || active === document.body || active.closest('[role=dialog]') !== null;
    if (lost && this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
  }
}
