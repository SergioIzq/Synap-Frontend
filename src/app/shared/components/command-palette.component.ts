import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Observable, catchError, debounceTime, distinctUntilChanged, map, merge, of, scan, switchMap } from 'rxjs';
import { Note, TaskSearchResult, areaHex, flattenAreaTree } from '../../core/models';
import { NoteService } from '../../core/services/api/note.service';
import { TaskService } from '../../core/services/api/task.service';
import { CommandPaletteService } from '../../core/services/command-palette.service';
import { AuthStore, PALETTE_RECENTS_PREFIX } from '../../core/stores/auth.store';
import { AreasStore } from '../../features/areas/store/areas.store';

/** Cuántos resultados se muestran por grupo (specs/busqueda-global). */
export const PALETTE_GROUP_SIZE = 5;
/** Cuántos recientes se recuerdan en el dispositivo (busqueda-global D3). */
export const PALETTE_MAX_RECENTS = 8;
/** Pausa tras la última pulsación antes de buscar. */
export const PALETTE_DEBOUNCE_MS = 150;

type ItemKind = 'task' | 'note' | 'area' | 'action';

/** Lo que se recuerda de un resultado abierto: lo justo para volver a abrirlo. */
export interface PaletteRecent {
  kind: Exclude<ItemKind, 'action'>;
  id: string;
  title: string;
}

interface PaletteItem {
  key: string;
  kind: ItemKind;
  title: string;
  subtitle: string | null;
  icon: string;
  color: string | null;
  run: () => void;
  /** Solo los resultados se guardan como recientes; las acciones no. */
  recent: PaletteRecent | null;
}

interface PaletteGroup {
  label: string;
  items: PaletteItem[];
}

interface RemoteResults {
  query: string;
  tasks: TaskSearchResult[];
  notes: Note[];
}

const NAV_ACTIONS: { label: string; path: string; icon: string }[] = [
  { label: 'Hoy', path: '/app/hoy', icon: 'pi pi-sun' },
  { label: 'Notas', path: '/app/notes', icon: 'pi pi-book' },
  { label: 'Ámbitos', path: '/app/ambitos', icon: 'pi pi-sitemap' },
  { label: 'Asistente', path: '/app/assistant', icon: 'pi pi-comments' },
  { label: 'Recordatorios', path: '/app/reminders', icon: 'pi pi-bell' },
  { label: 'Calendario', path: '/app/calendar', icon: 'pi pi-calendar' },
  { label: 'Configuración', path: '/app/settings', icon: 'pi pi-cog' },
];

/** Para comparar sin mayúsculas ni acentos, como la búsqueda del servidor. */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * Paleta de búsqueda global (specs/busqueda-global «[FRONT] Paleta de búsqueda global»,
 * busqueda-global D1 a D4). Compone tres fuentes en el front: la búsqueda de tareas, la de notas y
 * el árbol de ámbitos ya cargado. Cada grupo se pinta según llega, y la respuesta de una consulta
 * anterior nunca sustituye a la de la última (switchMap).
 *
 * Es una capa propia y no un p-dialog: así es a pantalla completa en móvil sin pelear con el
 * estilo de hoja que la app da a todos los diálogos en pantallas estrechas.
 */
@Component({
  selector: 'app-command-palette',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .mask {
      position: fixed;
      inset: 0;
      z-index: 1200;
      background: color-mix(in srgb, #000 45%, transparent);
    }

    .palette {
      position: fixed;
      z-index: 1201;
      top: 12vh;
      left: 50%;
      transform: translateX(-50%);
      width: min(40rem, calc(100vw - 2rem));
      max-height: 70vh;
      display: flex;
      flex-direction: column;
      background: var(--p-content-background);
      color: var(--p-text-color);
      border: 1px solid var(--p-content-border-color);
      border-radius: 12px;
      box-shadow: 0 20px 50px rgb(0 0 0 / 0.25);
      overflow: hidden;
    }

    .search {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--p-content-border-color);
      i { color: var(--p-text-muted-color); }
      input {
        flex: 1;
        min-width: 0;
        border: 0;
        outline: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 1rem;
      }
      .close { display: none; }
    }

    .results { overflow-y: auto; padding: 0.4rem 0; overscroll-behavior: contain; }
    .group-label {
      padding: 0.5rem 1rem 0.25rem;
      font-size: 0.72rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--p-text-muted-color);
    }

    .item {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      width: 100%;
      padding: 0.5rem 1rem;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      &.selected { background: var(--p-highlight-background, var(--p-content-hover-background)); }
      i { width: 1rem; text-align: center; color: var(--p-text-muted-color); }
      .dot { width: 0.55rem; height: 0.55rem; border-radius: 50%; flex: none; }
      .text { min-width: 0; display: flex; flex-direction: column; }
      .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .subtitle { font-size: 0.75rem; color: var(--p-text-muted-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    }

    .empty { padding: 1.25rem 1rem; text-align: center; font-size: 0.85rem; color: var(--p-text-muted-color); }

    /* Móvil: a pantalla completa (specs/busqueda-global «Móvil»). */
    @media (max-width: 767px) {
      .palette {
        inset: 0;
        top: 0;
        left: 0;
        transform: none;
        width: 100vw;
        max-height: none;
        height: 100dvh;
        border-radius: 0;
        border: 0;
        padding-top: env(safe-area-inset-top);
      }
      .search .close { display: inline-flex; }
      .item { padding: 0.75rem 1rem; }
    }
  `],
  template: `
    @if (palette.isOpen()) {
      <div class="mask" (click)="close()"></div>
      <div class="palette" role="dialog" aria-modal="true" aria-label="Buscar">
        <div class="search">
          <i class="pi pi-search" aria-hidden="true"></i>
          <input
            #input
            type="search"
            placeholder="Buscar tareas, notas, ámbitos o acciones…"
            aria-label="Buscar"
            role="combobox"
            aria-controls="palette-results"
            [attr.aria-activedescendant]="selectedKey() ? 'palette-' + selectedKey() : null"
            autocomplete="off"
            enterkeyhint="go"
            [value]="query()"
            (input)="setQuery($any($event.target).value)"
            (keydown)="onKeydown($event)"
          />
          <button type="button" class="close item" style="width: auto; padding: 0.25rem" aria-label="Cerrar" (click)="close()">
            <i class="pi pi-times"></i>
          </button>
        </div>

        <div class="results" id="palette-results" role="listbox">
          @for (group of groups(); track group.label) {
            <div class="group-label">{{ group.label }}</div>
            @for (item of group.items; track item.key) {
              <button
                type="button"
                class="item"
                role="option"
                [id]="'palette-' + item.key"
                [class.selected]="item.key === selectedKey()"
                [attr.aria-selected]="item.key === selectedKey()"
                (mousemove)="select(item.key)"
                (click)="choose(item)"
              >
                @if (item.color) {
                  <span class="dot" [style.background]="item.color"></span>
                } @else {
                  <i [class]="item.icon" aria-hidden="true"></i>
                }
                <span class="text">
                  <span class="title">{{ item.title }}</span>
                  @if (item.subtitle) {
                    <span class="subtitle">{{ item.subtitle }}</span>
                  }
                </span>
              </button>
            }
          } @empty {
            <div class="empty">Sin resultados</div>
          }
        </div>
      </div>
    }
  `,
})
export class CommandPaletteComponent {
  protected readonly palette = inject(CommandPaletteService);
  private readonly tasks = inject(TaskService);
  private readonly notes = inject(NoteService);
  private readonly areas = inject(AreasStore);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly query = signal('');
  private readonly _selected = signal(0);
  private readonly _recents = signal<PaletteRecent[]>([]);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');

  /** Las consultas al servidor, con pausa y descartando las respuestas de consultas anteriores. */
  private readonly remote = toSignal(
    toObservable(this.query).pipe(
      map((q) => q.trim()),
      debounceTime(PALETTE_DEBOUNCE_MS),
      distinctUntilChanged(),
      switchMap((q) => this.search(q)),
    ),
    { initialValue: { query: '', tasks: [], notes: [] } as RemoteResults },
  );

  /** Los elementos no archivados cuyo nombre contiene el texto, con su ruta en el árbol. */
  private readonly matchingAreas = computed(() => {
    const q = normalizeText(this.query());
    if (!q) return [];
    return flattenAreaTree(this.areas.tree()).filter((node) => normalizeText(node.name).includes(q));
  });

  protected readonly groups = computed<PaletteGroup[]>(() => {
    const q = normalizeText(this.query());
    const groups: PaletteGroup[] = [];

    if (!q) {
      const recents = this._recents().map((recent) => this.recentItem(recent));
      if (recents.length > 0) groups.push({ label: 'Recientes', items: recents });
      groups.push({ label: 'Acciones', items: NAV_ACTIONS.map((nav) => this.navItem(nav)) });
      return groups;
    }

    // Solo se pintan las respuestas de lo que hay escrito ahora mismo.
    const remote = this.remote();
    const fresh = remote.query === this.query().trim();
    const tasks = fresh ? remote.tasks.slice(0, PALETTE_GROUP_SIZE).map((task) => this.taskItem(task)) : [];
    const notes = fresh ? remote.notes.slice(0, PALETTE_GROUP_SIZE).map((note) => this.noteItem(note)) : [];
    const areas = this.matchingAreas()
      .slice(0, PALETTE_GROUP_SIZE)
      .map((node) => this.areaItem(node.id, node.name, node.path, node.effectiveColor));

    if (tasks.length > 0) groups.push({ label: 'Tareas', items: tasks });
    if (notes.length > 0) groups.push({ label: 'Notas', items: notes });
    if (areas.length > 0) groups.push({ label: 'Ámbitos', items: areas });

    const actions: PaletteItem[] = [
      ...NAV_ACTIONS.filter((nav) => normalizeText(`ir a ${nav.label}`).includes(q)).map((nav) => this.navItem(nav)),
      ...('nueva nota'.includes(q) ? [this.composeItem()] : []),
      ...this.matchingAreas()
        .slice(0, PALETTE_GROUP_SIZE)
        .map((node) => this.newTaskItem(node.id, node.name)),
    ];
    if (actions.length > 0) groups.push({ label: 'Acciones', items: actions });
    return groups;
  });

  private readonly flatItems = computed(() => this.groups().flatMap((group) => group.items));

  protected readonly selectedKey = computed(() => {
    const items = this.flatItems();
    if (items.length === 0) return null;
    return items[Math.min(this._selected(), items.length - 1)].key;
  });

  constructor() {
    // Cada vez que se abre: vacía, con los recientes de este usuario y el foco en el campo.
    effect(() => {
      if (!this.palette.isOpen()) return;
      this.query.set('');
      this._selected.set(0);
      this._recents.set(this.readRecents());
      void this.areas.ensureLoaded();
      setTimeout(() => this.input()?.nativeElement.focus());
    });
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this._selected.set(0);
  }

  protected select(key: string): void {
    const index = this.flatItems().findIndex((item) => item.key === key);
    if (index >= 0) this._selected.set(index);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const items = this.flatItems();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (items.length > 0) this._selected.set((this.currentIndex() + 1) % items.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (items.length > 0) this._selected.set((this.currentIndex() - 1 + items.length) % items.length);
        break;
      case 'Enter': {
        event.preventDefault();
        const item = items[this.currentIndex()];
        if (item) this.choose(item);
        break;
      }
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
    }
  }

  protected choose(item: PaletteItem): void {
    if (item.recent) this.remember(item.recent);
    this.close();
    item.run();
  }

  protected close(): void {
    this.palette.close();
  }

  private currentIndex(): number {
    return Math.min(this._selected(), Math.max(0, this.flatItems().length - 1));
  }

  private search(q: string): Observable<RemoteResults> {
    if (q.length < 2) return of({ query: q, tasks: [], notes: [] });

    // Cada fuente llega por su lado; un fallo deja su grupo vacío sin tumbar el otro.
    const tasks$ = this.tasks.search(q).pipe(
      map((tasks) => ({ tasks })),
      catchError(() => of({ tasks: [] as TaskSearchResult[] })),
    );
    const notes$ = this.notes.search({ term: q, page: 1, pageSize: PALETTE_GROUP_SIZE }).pipe(
      map((page) => ({ notes: page.items })),
      catchError(() => of({ notes: [] as Note[] })),
    );
    return merge(tasks$, notes$).pipe(
      scan((acc, part) => ({ ...acc, ...part }), { query: q, tasks: [], notes: [] } as RemoteResults),
    );
  }

  // ---- Elementos ----

  private taskItem(task: TaskSearchResult): PaletteItem {
    const where = task.rootAreaName === task.areaName ? task.areaName : `${task.rootAreaName} › ${task.areaName}`;
    return {
      key: `task-${task.id}`,
      kind: 'task',
      title: task.title,
      subtitle: task.status === 'done' ? `${where} · hecha` : where,
      icon: task.status === 'done' ? 'pi pi-check-square' : 'pi pi-stop',
      color: null,
      run: () => void this.router.navigate(['/app/tareas', task.id]),
      recent: { kind: 'task', id: task.id, title: task.title },
    };
  }

  private noteItem(note: Note): PaletteItem {
    const title = noteTitle(note);
    return {
      key: `note-${note.id}`,
      kind: 'note',
      title,
      subtitle: note.areaName ?? null,
      icon: 'pi pi-file',
      color: null,
      run: () => void this.router.navigate(['/app/notes', note.id]),
      recent: { kind: 'note', id: note.id, title },
    };
  }

  private areaItem(id: string, name: string, path: readonly string[], color: string | null): PaletteItem {
    return {
      key: `area-${id}`,
      kind: 'area',
      title: name,
      subtitle: path.length > 1 ? path.slice(0, -1).join(' › ') : null,
      icon: 'pi pi-sitemap',
      color: areaHex(color),
      run: () => void this.router.navigate(['/app/ambitos', id]),
      recent: { kind: 'area', id, title: name },
    };
  }

  private recentItem(recent: PaletteRecent): PaletteItem {
    const icon = { task: 'pi pi-stop', note: 'pi pi-file', area: 'pi pi-sitemap' }[recent.kind];
    const route = { task: '/app/tareas', note: '/app/notes', area: '/app/ambitos' }[recent.kind];
    return {
      key: `recent-${recent.kind}-${recent.id}`,
      kind: recent.kind,
      title: recent.title,
      subtitle: null,
      icon,
      color: null,
      run: () => void this.router.navigate([route, recent.id]),
      recent,
    };
  }

  private navItem(nav: { label: string; path: string; icon: string }): PaletteItem {
    return {
      key: `nav-${nav.path}`,
      kind: 'action',
      title: `Ir a ${nav.label}`,
      subtitle: null,
      icon: nav.icon,
      color: null,
      run: () => void this.router.navigateByUrl(nav.path),
      recent: null,
    };
  }

  /** El mismo compositor que el atajo «n» y el «+» de la barra. */
  private composeItem(): PaletteItem {
    return {
      key: 'compose-note',
      kind: 'action',
      title: 'Nueva nota',
      subtitle: null,
      icon: 'pi pi-plus',
      color: null,
      run: () => void this.router.navigate(['/app/notes'], { queryParams: { compose: 1 } }),
      recent: null,
    };
  }

  /** La página del elemento, donde está el formulario de nueva tarea. */
  private newTaskItem(id: string, name: string): PaletteItem {
    return {
      key: `new-task-${id}`,
      kind: 'action',
      title: `Nueva tarea en ${name}`,
      subtitle: null,
      icon: 'pi pi-plus-circle',
      color: null,
      run: () => void this.router.navigate(['/app/ambitos', id]),
      recent: null,
    };
  }

  // ---- Recientes ----

  private recentsKey(): string | null {
    const userId = this.auth.userId();
    return userId ? `${PALETTE_RECENTS_PREFIX}${userId}` : null;
  }

  private readRecents(): PaletteRecent[] {
    const key = this.recentsKey();
    if (!key) return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(parsed) ? (parsed as PaletteRecent[]).slice(0, PALETTE_MAX_RECENTS) : [];
    } catch {
      return [];
    }
  }

  private remember(recent: PaletteRecent): void {
    const key = this.recentsKey();
    if (!key) return;
    const next = [recent, ...this.readRecents().filter((r) => !(r.kind === recent.kind && r.id === recent.id))].slice(
      0,
      PALETTE_MAX_RECENTS,
    );
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Sin almacenamiento no hay recientes; la paleta sigue funcionando.
    }
    this._recents.set(next);
  }
}

/** El título de una nota, o el principio de su contenido si no tiene. */
function noteTitle(note: Note): string {
  const title = note.title?.trim() || note.metadataTitle?.trim();
  if (title) return title;
  const firstLine = note.content.split(/\r?\n/).find((line) => line.trim())?.trim() ?? '';
  return firstLine.length > 80 ? `${firstLine.slice(0, 80)}…` : firstLine || 'Sin título';
}
