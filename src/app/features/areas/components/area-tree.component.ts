import { ChangeDetectionStrategy, Component, computed, inject, input, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { TreeNode } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TreeModule } from 'primeng/tree';
import type { TreeNodeDropEvent } from 'primeng/types/tree';
import { AreaTreeNode, areaTone, areaIconClass } from '../../../core/models';
import { AreasStore } from '../store/areas.store';
import { AreaDialogComponent } from './area-dialog.component';

/**
 * El árbol de ámbitos (specs/ambitos «Árbol de ámbitos»): en la columna del maestro-detalle de
 * escritorio y en la página «Ámbitos» del móvil. Cada nodo lleva icono, color heredado, nombre y pendientes;
 * se recuerda qué nodos están desplegados y se marca el elemento abierto.
 */
@Component({
  selector: 'app-area-tree',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AreaDialogComponent, ButtonModule, RouterLink, TreeModule],
  styles: [`
    :host { display: block; min-width: 0; }

    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem;
      padding: 0 0.25rem 0 0.75rem;

      a {
        font-size: var(--synap-text-xs);
        font-weight: 700;
        color: var(--p-text-muted-color);
        text-decoration: none;
        &:hover { color: var(--p-text-color); }
      }
    }

    .empty { margin: 0.25rem 0.75rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    :host ::ng-deep .p-tree {
      padding: 0;
      background: transparent;
      color: inherit;
    }

    :host ::ng-deep .p-tree-node-content {
      padding: 0.1rem 0.2rem;
      border-radius: var(--synap-radius-control);
    }

    :host ::ng-deep .p-tree-node-toggle-button { width: 1.4rem; height: 1.4rem; flex-shrink: 0; }

    .node {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex: 1;
      min-width: 0;
      padding: 0.2rem 0.1rem;
      color: var(--p-text-color);
      text-decoration: none;
      font-size: var(--synap-text-sm);

      &.active { color: var(--p-primary-color); font-weight: 700; }
      &:hover .name { text-decoration: underline; }

      i { font-size: var(--synap-text-sm); flex-shrink: 0; }
      .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pending {
        flex-shrink: 0;
        min-width: 1.2rem;
        padding: 0 0.35rem;
        border-radius: 999px;
        background: var(--synap-page-bg);
        color: var(--p-text-muted-color);
        font-size: var(--synap-text-xs);
        font-weight: 600;
        text-align: center;
      }
    }

    .row { display: flex; align-items: center; min-width: 0; width: 100%; }

    .add-child { opacity: 0; transition: opacity 0.15s; }
    .row:hover .add-child, .row:focus-within .add-child { opacity: 1; }

    /* En táctil no hay hover: el botón de hijo siempre visible en la página «Ámbitos». */
    :host(.touch) .add-child { opacity: 1; }
  `],
  template: `
    @if (showHeader()) {
      <div class="head">
        <a routerLink="/app/ambitos">Ámbitos</a>
        <p-button icon="pi pi-plus" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Nuevo ámbito" (onClick)="createRoot()" />
      </div>
    }

    <!-- Sin nodos no se pinta p-tree: su mensaje vacío por defecto sale en inglés. -->
    @if (store.tree().length) {
    <p-tree
      [value]="nodes()"
      (onNodeExpand)="toggle($event.node, true)"
      (onNodeCollapse)="toggle($event.node, false)"
      ariaLabel="Ámbitos"
      [indentation]="0.85"
      [draggableNodes]="true"
      [droppableNodes]="true"
      [validateDrop]="true"
      (onNodeDrop)="drop($event)"
    >
      <ng-template #node let-node>
        <span class="row">
          <a class="node" [routerLink]="['/app/ambitos', node.key]" [class.active]="node.key === activeId()" [attr.aria-current]="node.key === activeId() ? 'page' : null">
            <i [class]="icon(node.data)" [style.color]="color(node.data)"></i>
            <span class="name">{{ node.data.name }}</span>
            @if (node.data.pending > 0) {
              <span class="pending" [attr.aria-label]="node.data.pending + ' pendientes'">{{ node.data.pending }}</span>
            }
          </a>
          <p-button
            class="add-child"
            icon="pi pi-plus"
            size="small"
            severity="secondary"
            [text]="true"
            [rounded]="true"
            [ariaLabel]="'Nuevo hijo de ' + node.data.name"
            (onClick)="createChild(node.data, $event)"
          />
        </span>
      </ng-template>
    </p-tree>
    } @else if (store.loaded()) {
      <p class="empty">Aún no tienes ámbitos.</p>
    }

    <app-area-dialog (saved)="opened($event)" />
  `,
})
export class AreaTreeComponent {
  protected readonly store = inject(AreasStore);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required(AreaDialogComponent);

  readonly showHeader = input(true);

  /** El elemento abierto, leído de la URL «/app/ambitos/:id». */
  protected readonly activeId = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => areaIdFrom(event.urlAfterRedirects)),
    ),
    { initialValue: areaIdFrom(this.router.url) },
  );

  protected readonly nodes = computed<TreeNode<AreaTreeNode>[]>(() => {
    const expanded = this.store.expanded();
    const toNode = (area: AreaTreeNode): TreeNode<AreaTreeNode> => ({
      key: area.id,
      data: area,
      expanded: expanded.has(area.id),
      leaf: area.children.length === 0,
      // Solo se suelta entre hermanos, nunca dentro de otro nodo: arrastrar reordena, no mueve.
      droppable: false,
      children: area.children.map(toNode),
    });
    return this.store.tree().map(toNode);
  });

  constructor() {
    void this.store.ensureLoaded();
  }

  /**
   * Reordenar arrastrando (specs/ambitos «Árbol de ámbitos»): solo se acepta soltar entre hermanos
   * del mismo padre. Tras aceptar, PrimeNG ya ha recolocado el nodo en el array de hermanos, de
   * donde se lee el nuevo orden.
   */
  protected drop(event: TreeNodeDropEvent): void {
    const dragged = event.dragNode?.data as AreaTreeNode | undefined;
    const target = event.dropNode?.data as AreaTreeNode | undefined;
    if (!dragged || !target || event.dropPoint !== 'between' || dragged.parentId !== target.parentId) return;

    event.accept?.();
    const siblings = event.dropNode?.parent?.children ?? this.nodes();
    void this.store.reorder(dragged.parentId, siblings.map((node) => node.key!));
  }

  protected toggle(node: TreeNode<AreaTreeNode>, expanded: boolean): void {
    if (node.key) this.store.setExpanded(node.key, expanded);
  }

  createRoot(): void {
    this.dialog().open({ mode: 'create', parentId: null });
  }

  protected createChild(area: AreaTreeNode, event?: Event): void {
    event?.stopPropagation();
    this.dialog().open({ mode: 'create', parentId: area.id, suggestedKind: this.store.suggestedChildKind(area.id) });
  }

  protected opened(id: string): void {
    this.store.reveal(id);
    void this.router.navigate(['/app/ambitos', id]);
  }

  protected icon(area: AreaTreeNode): string {
    return areaIconClass(area.icon);
  }

  protected color(area: AreaTreeNode): string | null {
    return areaTone(area.effectiveColor);
  }
}

function areaIdFrom(url: string): string | null {
  return /^\/app\/ambitos\/([^/?#]+)/.exec(url)?.[1] ?? null;
}
