import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AreaTreeComponent } from '../components/area-tree.component';

/**
 * Sección «Ámbitos» (specs/ambitos «Árbol de ámbitos», design.md D7): en escritorio, maestro-detalle
 * con el árbol siempre visible a la izquierda y el elemento seleccionado a la derecha. En móvil la
 * columna desaparece: «/ambitos» ya pinta el árbol y «/ambitos/:id» ocupa la pantalla.
 */
@Component({
  selector: 'app-areas-layout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AreaTreeComponent, RouterOutlet],
  styles: [`
    :host {
      display: grid;
      grid-template-columns: 17rem minmax(0, 1fr);
      column-gap: 1.5rem;
      align-items: start;
    }

    /* La fila 1 es para la cabecera de «Ámbitos», a todo el ancho; el árbol y el detalle van en la 2. */
    .tree-col {
      grid-area: 2 / 1;
      position: sticky;
      top: 0;
      max-height: calc(100dvh - 4rem - var(--synap-focus-h, 0px));
      overflow-y: auto;
      padding: 0.5rem 0.25rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
    }

    @media (max-width: 767px) {
      :host { display: block; }
      .tree-col { display: none; }
    }
  `],
  template: `
    <aside class="tree-col" aria-label="Árbol de ámbitos">
      <app-area-tree />
    </aside>
    <router-outlet />
  `,
})
export class AreasLayoutPage {}
