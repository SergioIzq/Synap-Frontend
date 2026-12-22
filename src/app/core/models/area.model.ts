/**
 * Ámbitos y elementos (specs/ambitos). Un ámbito es un elemento sin padre; color e icono salen de
 * conjuntos cerrados que el servidor valida (ambitos-y-tareas design.md D7).
 */

/** Un nodo del árbol tal como lo devuelve GET /api/areas/tree: lista plana con contadores del subárbol. */
export interface AreaNode {
  id: string;
  parentId: string | null;
  name: string;
  kind: string | null;
  /** Color propio; null hereda el del ancestro más cercano que lo tenga. */
  color: string | null;
  icon: string | null;
  /** Solo en un ámbito: el nivel N nombra el tipo de los elementos a N pasos. */
  levelNames: string[] | null;
  /** Orden manual entre hermanos: 0 es el primero. */
  position: number;
  pending: number;
  done: number;
  total: number;
}

/** Un paso de la ruta de ancestros, del ámbito al propio elemento. */
export interface AreaCrumb {
  id: string;
  name: string;
  color: string | null;
  icon: string | null;
}

/** GET /api/areas/{id}. */
export interface AreaDetail {
  id: string;
  parentId: string | null;
  name: string;
  kind: string | null;
  color: string | null;
  icon: string | null;
  levelNames: string[] | null;
  archived: boolean;
  archivedAt: string | null;
  path: AreaCrumb[];
  children: AreaNode[];
  /** El nombre de nivel que corresponde a un hijo nuevo, si el ámbito lo define. */
  suggestedChildKind: string | null;
}

/** GET /api/areas/archived. */
export interface ArchivedArea {
  id: string;
  name: string;
  kind: string | null;
  color: string | null;
  icon: string | null;
  archivedAt: string;
  path: AreaCrumb[];
}

/** Lo que se envía al crear o editar un elemento. `parentId` solo cuenta al crear. */
export interface AreaInput {
  parentId?: string | null;
  name: string;
  kind?: string | null;
  color?: string | null;
  icon?: string | null;
  levelNames?: string[] | null;
}

/** Un nodo con sus hijos, ya colocado en el árbol y con el color heredado resuelto. */
export interface AreaTreeNode extends AreaNode {
  depth: number;
  effectiveColor: string | null;
  /** Nombres desde el ámbito hasta el propio nodo. */
  path: string[];
  children: AreaTreeNode[];
}

/** Una opción de los selectores de elemento: nombre más la ruta para distinguir homónimos. */
export interface AreaOption {
  id: string;
  name: string;
  pathLabel: string;
  color: string | null;
  icon: string | null;
  depth: number;
}

export const MAX_LEVELS = 10;
export const MAX_AREA_NAME = 100;
export const MAX_AREA_KIND = 40;
export const MAX_LEVEL_NAME = 40;

/**
 * La paleta cerrada, con el mismo nombre que guarda el servidor (AreaAppearance.Colors), y su
 * tono en cada tema, legible también como texto (rediseno-visual design.md D2).
 */
export const AREA_COLORS: Record<string, { label: string; light: string; dark: string }> = {
  slate: { label: 'Gris', light: '#50607a', dark: '#a3b1c6' },
  red: { label: 'Rojo', light: '#c42626', dark: '#ff8a8a' },
  orange: { label: 'Naranja', light: '#b34508', dark: '#ff9a57' },
  amber: { label: 'Ámbar', light: '#955400', dark: '#f0ab3d' },
  green: { label: 'Verde', light: '#157a3c', dark: '#4fc583' },
  teal: { label: 'Turquesa', light: '#0b746b', dark: '#3fcabb' },
  sky: { label: 'Celeste', light: '#036fa8', dark: '#54bff5' },
  blue: { label: 'Azul', light: '#2160dc', dark: '#7db0ff' },
  indigo: { label: 'Índigo', light: '#4f46e5', dark: '#9a94ff' },
  violet: { label: 'Violeta', light: '#7a3fe0', dark: '#bb9cff' },
  pink: { label: 'Rosa', light: '#c01f6e', dark: '#f785bd' },
};

/** Los iconos permitidos: nombres de PrimeIcons sin el prefijo `pi-` (AreaAppearance.Icons). */
export const AREA_ICONS = [
  'folder', 'briefcase', 'building', 'book', 'graduation-cap', 'home', 'user', 'users', 'heart', 'star',
  'flag', 'code', 'desktop', 'mobile', 'globe', 'wallet', 'shopping-cart', 'car', 'calendar', 'bolt',
  'palette', 'camera', 'music', 'sun',
] as const;

export const DEFAULT_AREA_ICON = 'folder';

/** El color de un ámbito para texto, iconos y trazos, legible en los dos temas; null si no tiene. */
export function areaTone(color: string | null | undefined): string | null {
  const tones = color ? AREA_COLORS[color] : undefined;
  return tones ? `light-dark(${tones.light}, ${tones.dark})` : null;
}

/** La clase de PrimeIcons de un icono guardado, con la carpeta por defecto. */
export function areaIconClass(icon: string | null | undefined): string {
  return `pi pi-${icon || DEFAULT_AREA_ICON}`;
}

/** Por el orden manual (specs/ambitos); el nombre solo desempata. */
const bySiblingOrder = (a: AreaNode, b: AreaNode) =>
  a.position - b.position || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

/**
 * Construye el árbol desde la lista plana del servidor, con los hermanos en su orden manual y heredando
 * el color. Un nodo cuyo padre no llega (archivado) no se muestra: el servidor ya excluye el
 * subárbol, esto solo cubre una respuesta incoherente.
 */
export function buildAreaTree(nodes: readonly AreaNode[]): AreaTreeNode[] {
  const byParent = new Map<string | null, AreaNode[]>();
  for (const node of nodes) {
    const siblings = byParent.get(node.parentId) ?? [];
    siblings.push(node);
    byParent.set(node.parentId, siblings);
  }

  const build = (parentId: string | null, depth: number, inherited: string | null, path: string[]): AreaTreeNode[] =>
    [...(byParent.get(parentId) ?? [])].sort(bySiblingOrder).map((node) => {
      const effectiveColor = node.color ?? inherited;
      const nodePath = [...path, node.name];
      return {
        ...node,
        depth,
        effectiveColor,
        path: nodePath,
        children: build(node.id, depth + 1, effectiveColor, nodePath),
      };
    });

  return build(null, 0, null, []);
}

/** El árbol recorrido en orden, para los selectores. */
export function flattenAreaTree(tree: readonly AreaTreeNode[]): AreaTreeNode[] {
  return tree.flatMap((node) => [node, ...flattenAreaTree(node.children)]);
}

export function toAreaOption(node: AreaTreeNode): AreaOption {
  return {
    id: node.id,
    name: node.name,
    pathLabel: node.path.join(' › '),
    color: node.effectiveColor,
    icon: node.icon,
    depth: node.depth,
  };
}

/** El propio elemento y todos sus descendientes: destinos imposibles al moverlo. */
export function subtreeIds(nodes: readonly AreaNode[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of nodes) {
      if (node.parentId && ids.has(node.parentId) && !ids.has(node.id)) {
        ids.add(node.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** «Montrel › ACME › Web». */
export function crumbsLabel(path: readonly AreaCrumb[]): string {
  return path.map((crumb) => crumb.name).join(' › ');
}
