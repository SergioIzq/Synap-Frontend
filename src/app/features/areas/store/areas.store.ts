import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { AreaService } from '../../../core/services/api/area.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  AreaInput,
  AreaNode,
  AreaOption,
  AreaTreeNode,
  buildAreaTree,
  flattenAreaTree,
  subtreeIds,
  toAreaOption,
} from '../../../core/models';
import { apiErrorMessage, isHandledGlobally } from '../../../core/utils/http-errors';

const EXPANDED_KEY = 'areas_expanded';

function readExpanded(): Set<string> {
  try {
    const value = localStorage.getItem(EXPANDED_KEY);
    if (value) return new Set<string>(JSON.parse(value) as string[]);
  } catch {
    // Almacenamiento bloqueado o valor corrupto: se empieza todo plegado.
  }
  return new Set<string>();
}

function saveExpanded(expanded: Set<string>): void {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]));
  } catch {
    // Sin almacenamiento solo se pierde el recuerdo, no el árbol.
  }
}

/**
 * El árbol de ámbitos del usuario (specs/ambitos, ambitos-y-tareas design.md D2 y D7). El servidor
 * devuelve una lista plana con los contadores y aquí se construye la jerarquía. Tras cualquier
 * cambio de elementos o tareas se vuelve a pedir: es una sola consulta y así los contadores siempre
 * coinciden con el servidor. Qué nodos están desplegados se recuerda en este dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class AreasStore {
  private readonly service = inject(AreaService);
  private readonly notifications = inject(NotificationService);

  private readonly _nodes = signal<AreaNode[]>([]);
  private readonly _loaded = signal(false);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _expanded = signal<Set<string>>(readExpanded());

  readonly nodes = this._nodes.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();
  readonly expanded = this._expanded.asReadonly();

  readonly tree = computed<AreaTreeNode[]>(() => buildAreaTree(this._nodes()));

  /** Todos los elementos no archivados en orden de árbol, para los selectores. */
  readonly options = computed<AreaOption[]>(() => flattenAreaTree(this.tree()).map(toAreaOption));

  private readonly byId = computed(() => new Map(flattenAreaTree(this.tree()).map((node) => [node.id, node])));

  node(id: string | null | undefined): AreaTreeNode | undefined {
    return id ? this.byId().get(id) : undefined;
  }

  /** Los ámbitos (elementos raíz) no archivados, en el orden del usuario. */
  readonly roots = computed<AreaTreeNode[]>(() => this.tree());

  /** El id del ámbito raíz de un elemento; undefined si no está en el árbol (o está archivado). */
  rootIdOf(id: string | null | undefined): string | undefined {
    let node = this.node(id);
    while (node?.parentId) node = this.node(node.parentId);
    return node?.id;
  }

  /** Si un elemento es `ancestorId` o cuelga de él. */
  isWithin(id: string | null | undefined, ancestorId: string): boolean {
    for (let current = id; current; current = this.node(current)?.parentId) {
      if (current === ancestorId) return true;
    }
    return false;
  }

  /**
   * El tipo que se propone para un hijo nuevo: el nombre de nivel del ámbito para esa profundidad
   * (el nivel N nombra a los elementos a N pasos del ámbito).
   */
  suggestedChildKind(parentId: string | null): string | null {
    const parent = this.node(parentId);
    if (!parent) return null;
    let root: AreaTreeNode = parent;
    while (root.parentId) {
      const up = this.node(root.parentId);
      if (!up) break;
      root = up;
    }
    return root.levelNames?.[parent.depth] ?? null;
  }

  /** Destinos válidos al mover un elemento: todos menos él mismo y su subárbol. */
  moveTargets(id: string): AreaOption[] {
    const excluded = subtreeIds(this._nodes(), id);
    return this.options().filter((option) => !excluded.has(option.id));
  }

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      this._nodes.set(await firstValueFrom(this.service.tree()));
      this._loaded.set(true);
    } catch (err) {
      this._error.set(apiErrorMessage(err, 'No se pudieron cargar tus ámbitos.'));
    } finally {
      this._loading.set(false);
    }
  }

  /** Carga el árbol solo si aún no se ha hecho en esta sesión. */
  async ensureLoaded(): Promise<void> {
    if (!this._loaded() && !this._loading()) await this.load();
  }

  isExpanded(id: string): boolean {
    return this._expanded().has(id);
  }

  setExpanded(id: string, expanded: boolean): void {
    if (this._expanded().has(id) === expanded) return;
    this._expanded.update((current) => {
      const next = new Set(current);
      if (expanded) next.add(id);
      else next.delete(id);
      saveExpanded(next);
      return next;
    });
  }

  /** Despliega los ancestros de un elemento para que se vea en el árbol. */
  reveal(id: string): void {
    let parentId = this.node(id)?.parentId ?? null;
    while (parentId) {
      this.setExpanded(parentId, true);
      parentId = this.node(parentId)?.parentId ?? null;
    }
  }

  // ---- Cambios: cada uno avisa con un toast y vuelve a pedir el árbol ----

  async create(input: AreaInput): Promise<string> {
    const id = await this.mutate(this.service.create(input), input.parentId ? 'Elemento creado' : 'Ámbito creado', 'No se pudo crear.');
    if (input.parentId) this.setExpanded(input.parentId, true);
    return id;
  }

  async update(id: string, input: AreaInput): Promise<void> {
    await this.mutate(this.service.update(id, input), 'Cambios guardados', 'No se pudieron guardar los cambios.');
  }

  async move(id: string, parentId: string | null): Promise<void> {
    await this.mutate(this.service.move(id, parentId), 'Elemento movido', 'No se pudo mover.');
    if (parentId) this.setExpanded(parentId, true);
  }

  async archive(id: string): Promise<void> {
    await this.mutate(this.service.archive(id), 'Archivado', 'No se pudo archivar.');
  }

  async restore(id: string): Promise<void> {
    await this.mutate(this.service.restore(id), 'Restaurado', 'No se pudo restaurar.');
  }

  /** Solo un elemento vacío; si tiene contenido, el mensaje del servidor sugiere archivarlo. */
  async delete(id: string): Promise<void> {
    await this.mutate(this.service.delete(id), 'Eliminado', 'No se pudo eliminar.');
    this.setExpanded(id, false);
  }

  /**
   * Orden manual de los hijos de `parentId` (null para los ámbitos). Se aplica al momento, sin
   * esperar al servidor ni avisar; si el servidor lo rechaza, se avisa y se recarga el árbol.
   * Devuelve si se guardó.
   */
  async reorder(parentId: string | null, areaIds: string[]): Promise<boolean> {
    const positions = new Map(areaIds.map((id, index) => [id, index]));
    this._nodes.update((nodes) => nodes.map((node) => (positions.has(node.id) ? { ...node, position: positions.get(node.id)! } : node)));
    try {
      await firstValueFrom(this.service.reorder(parentId, areaIds));
      return true;
    } catch (err) {
      if (!isHandledGlobally(err)) {
        this.notifications.error(apiErrorMessage(err, 'No se pudo cambiar el orden.'));
      }
      await this.load();
      return false;
    }
  }

  /** Tras crear, mover, completar o borrar tareas: solo cambian los contadores. */
  async refreshCounters(): Promise<void> {
    if (!this._loaded()) return;
    try {
      this._nodes.set(await firstValueFrom(this.service.tree()));
    } catch {
      // Se conservan los contadores anteriores; el siguiente cambio vuelve a intentarlo.
    }
  }

  reset(): void {
    this._nodes.set([]);
    this._loaded.set(false);
    this._error.set(null);
  }

  /** Avisa del resultado y relanza el error para que el diálogo siga abierto. */
  private async mutate<T>(request: Observable<T>, success: string, fallback: string): Promise<T> {
    this._saving.set(true);
    try {
      const result = await firstValueFrom(request);
      this.notifications.success(success);
      await this.load();
      return result;
    } catch (err) {
      if (!isHandledGlobally(err)) {
        this.notifications.error(apiErrorMessage(err, fallback));
      }
      throw err;
    } finally {
      this._saving.set(false);
    }
  }
}
