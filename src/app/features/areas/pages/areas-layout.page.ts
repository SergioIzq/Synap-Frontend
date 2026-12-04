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
      gap: 1.5rem;
      align-items: start;
    }

    .tree-col {
      position: sticky;
      top: 0;
      max-height: calc(100dvh - 4rem);
      overflow-y: auto;
      padding: 0.5rem 0.25rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--p-border-radius-lg, 10px);
      background: var(--p-content-background);
    }

    .detail { min-width: 0; }

    @media (max-width: 767px) {
      :host { display: block; }
      .tree-col { display: none; }
    }
  `],
  template: `
    <aside class="tree-col" aria-label="Árbol de ámbitos">
      <app-area-tree />
    </aside>
    <div class="detail">
      <router-outlet />
    </div>
  `,
})
export class AreasLayoutPage {}
