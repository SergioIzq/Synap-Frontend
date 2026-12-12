import { Injectable, signal } from '@angular/core';

/**
 * Abre y cierra la paleta de búsqueda global (busqueda-global D3). El shell la abre desde el atajo
 * Ctrl/Cmd+K, el botón de la barra lateral y la entrada «Buscar» de la hoja «Más».
 */
@Injectable({ providedIn: 'root' })
export class CommandPaletteService {
  private readonly _open = signal(false);

  readonly isOpen = this._open.asReadonly();

  open(): void {
    this._open.set(true);
  }

  close(): void {
    this._open.set(false);
  }
}
