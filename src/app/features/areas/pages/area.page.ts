import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { CdkDrag, CdkDragDrop, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ConfirmationService, MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MenuModule } from 'primeng/menu';
import { ProgressBarModule } from 'primeng/progressbar';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { AreaDetail, AreaNode, Note, areaTone, areaIconClass } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { NoteService } from '../../../core/services/api/note.service';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { onFocusChange } from '../../../core/stores/focus.store';
import { FocusTimeComponent } from '../../focus/components/focus-time.component';
import { ReservedTimeComponent } from '../../calendar/components/reserved-time.component';
import { TimeBlockActions } from '../../calendar/services/time-block-actions.service';
import { AreaGoalsComponent } from '../components/area-goals.component';
import { AreaDialogComponent } from '../components/area-dialog.component';
import { AreaPickerComponent } from '../components/area-picker.component';
import { AreaTasksComponent } from '../components/area-tasks.component';
import { AreaGoalsStore } from '../store/area-goals.store';
import { AreaTasksStore } from '../store/area-tasks.store';
import { AreasStore } from '../store/areas.store';

/** Todas las notas de un elemento, también las completadas o sin estado. */
const ALL_NOTE_STATUSES = ['pending', 'inProgress', 'paused', 'completed', 'none'] as const;

/**
 * La página de un elemento (specs/ambitos «Página de elemento»): ruta de ancestros, hijos con su
 * progreso, tareas y notas, y las acciones de editar, mover, archivar, borrar y crear dentro.
 */
@Component({
  selector: 'app-area-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AreaTasksStore, AreaGoalsStore],
  imports: [
    AreaDialogComponent,
    AreaGoalsComponent,
    AreaPickerComponent,
    AreaTasksComponent,
    ButtonModule,
    CdkDrag,
    CdkDropList,
    DialogModule,
    FocusTimeComponent,
    ReservedTimeComponent,
    MenuModule,
    ProgressBarModule,
    RouterLink,
    SkeletonModule,
    TagModule,
  ],
  styles: [`
    :host { display: block; grid-area: 2 / 2; min-width: 0; }

    nav.crumbs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem;
      margin-bottom: 0.4rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);

      a { color: inherit; text-decoration: none; }
      a:hover { color: var(--p-text-color); text-decoration: underline; }
      i { font-size: var(--synap-text-xs); }
    }

    .head {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      margin-bottom: 1.25rem;

      .icon { font-size: 2rem; margin-top: 0.55rem; }
      .title { flex: 1; min-width: 0; }
      h1 { margin: 0; font-size: var(--synap-text-title); font-weight: 800; line-height: 1.05; letter-spacing: -0.045em; text-wrap: balance; overflow-wrap: anywhere; }
      .sub { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin-top: 0.3rem; }
      .actions { display: flex; gap: 0.25rem; flex-shrink: 0; }
    }

    section { margin-bottom: 2.25rem; }
    section > h2, .section-head h2 { margin: 0; font-size: var(--synap-text-lg); }
    .section-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.75rem; }

    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr)); gap: 0.6rem; }

    .card {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      padding: 0.75rem 0.85rem;
      border: 1px solid var(--p-content-border-color);
            border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
      color: var(--p-text-color);
      text-decoration: none;
      min-width: 0;

      &:hover { background: var(--p-content-hover-background); }
      .name { display: flex; align-items: center; gap: 0.45rem; font-weight: 600; overflow-wrap: anywhere; }
      .info { display: flex; justify-content: space-between; gap: 0.5rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    }

    :host ::ng-deep .p-progressbar { height: 0.35rem; }

    /* Reordenar tarjetas arrastrando (specs/ambitos «Página de elemento»). */
    .card[cdkDrag] { cursor: grab; }
    .card.cdk-drag-preview { box-shadow: 0 8px 24px rgb(0 0 0 / 0.35); cursor: grabbing; }
    .card.cdk-drag-placeholder { opacity: 0.35; }
    .cards.cdk-drop-list-dragging .card:not(.cdk-drag-placeholder) { transition: transform 0.2s ease; }

    .notes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
    .notes a {
      display: block;
      padding: 0.55rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
      color: var(--p-text-color);
      text-decoration: none;
      font-size: var(--synap-text-sm);
      overflow-wrap: anywhere;
      &:hover { background: var(--p-content-hover-background); }
    }

    .empty { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }

    .missing { text-align: center; padding: 3rem 1rem; i { font-size: var(--synap-text-xl); color: var(--p-text-muted-color); } h1 { font-size: var(--synap-text-xl); } }

    .move-form { display: flex; flex-direction: column; gap: 0.75rem; }
    .move-form p { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }

    @media (max-width: 767px) {
      .head .actions .label-btn { display: none; }
    }
  `],
  template: `
    @if (state() === 'missing') {
      <div class="missing">
        <i class="pi pi-folder-open"></i>
        <h1>No se encontró este elemento</h1>
        <p class="empty">Puede que se haya borrado o que el enlace no sea tuyo.</p>
        <p-button label="Volver a Ámbitos" icon="pi pi-arrow-left" routerLink="/app/ambitos" />
      </div>
    } @else if (area(); as a) {
      <nav class="crumbs" aria-label="Ruta">
        <a routerLink="/app/ambitos">Ámbitos</a>
        @for (crumb of a.path.slice(0, -1); track crumb.id) {
          <i class="pi pi-chevron-right"></i>
          <a [routerLink]="['/app/ambitos', crumb.id]">{{ crumb.name }}</a>
        }
      </nav>

      <header class="head">
        <i class="icon" [class]="iconClass()" [style.color]="color()"></i>
        <div class="title">
          <h1>{{ a.name }}</h1>
          <div class="sub">
            @if (a.kind) {
              <p-tag [value]="a.kind" severity="secondary" />
            }
            @if (a.archived) {
              <p-tag value="Archivado" severity="warn" icon="pi pi-inbox" />
            }
          </div>
        </div>
        <div class="actions">
          @if (!a.archived) {
            <p-button class="label-btn" [label]="newChildLabel()" icon="pi pi-plus" size="small" severity="secondary" [outlined]="true" (onClick)="createChild()" />
          } @else {
            <p-button label="Restaurar" icon="pi pi-undo" size="small" severity="secondary" [outlined]="true" (onClick)="restore()" />
          }
          <p-button icon="pi pi-ellipsis-v" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Más acciones" (onClick)="menu.toggle($event)" />
          <p-menu #menu [model]="menuItems()" [popup]="true" appendTo="body" />
        </div>
      </header>

      @if (a.children.length > 0) {
        <section>
          <h2 style="margin-bottom: 0.75rem">{{ childrenTitle() }}</h2>
          <div
            class="cards"
            cdkDropList
            cdkDropListOrientation="mixed"
            [cdkDropListDisabled]="a.archived"
            (cdkDropListDropped)="reorderChildren($event)"
          >
            @for (child of a.children; track child.id) {
              <a
                class="card"
                cdkDrag
                [cdkDragStartDelay]="{ touch: 250, mouse: 0 }"
                [routerLink]="['/app/ambitos', child.id]"
                [style.--card-color]="childColor(child)"
              >
                <span class="name"><i [class]="childIcon(child)" [style.color]="childColor(child)"></i>{{ child.name }}</span>
                <span class="info">
                  <span>{{ child.kind || '' }}</span>
                  <span>{{ child.pending }} pendiente{{ child.pending === 1 ? '' : 's' }}</span>
                </span>
                <p-progressbar [value]="progress(child)" [showValue]="false" [attr.aria-label]="child.done + ' de ' + child.total + ' tareas hechas'" />
              </a>
            }
          </div>
        </section>
      }

      <section>
        <app-focus-time #time [areaId]="a.id" [canStart]="!a.archived" />
      </section>

      <section>
        <app-reserved-time [areaId]="a.id" [title]="a.name" [closed]="a.archived" (changed)="time.reload()" />
      </section>

      <section>
        <app-area-goals [areaId]="a.id" [canAdd]="!a.archived" />
      </section>

      <section>
        <app-area-tasks [areaId]="a.id" [canAdd]="!a.archived" />
      </section>

      <section>
        <div class="section-head">
          <h2>Notas</h2>
          @if (!a.archived) {
            <p-button label="Nueva nota" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="createNote()" />
          }
        </div>
        @if (notes().length === 0) {
          <p class="empty">Ninguna nota cuelga de este elemento.</p>
        } @else {
          <ul class="notes">
            @for (note of notes(); track note.id) {
              <li><a [routerLink]="['/app/notes', note.id]">{{ noteTitle(note) }}</a></li>
            }
          </ul>
        }
      </section>

      <p-dialog header="Mover" [visible]="moving()" (visibleChange)="moving.set($event)" [modal]="true" [dismissableMask]="true" [draggable]="false" [style]="{ width: 'min(440px, calc(100vw - 2rem))' }">
        <div class="move-form">
          <p>Se mueve con todo lo que contiene: subelementos, tareas y notas.</p>
          <app-area-picker [options]="moveTargets()" [(value)]="moveTarget" placeholder="Convertir en ámbito (sin padre)" ariaLabel="Destino" />
          <div class="buttons">
            <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="moving.set(false)" />
            <p-button label="Mover" icon="pi pi-check" [loading]="store.saving()" [disabled]="moveTarget() === a.parentId" (onClick)="move()" />
          </div>
        </div>
      </p-dialog>
    } @else {
      <p-skeleton height="2rem" width="40%" styleClass="mb-3" />
      <p-skeleton height="12rem" />
    }

    <app-area-dialog (saved)="afterDialog($event)" />
  `,
})
export class AreaPage {
  protected readonly store = inject(AreasStore);
  private readonly tasksStore = inject(AreaTasksStore);
  private readonly goalsStore = inject(AreaGoalsStore);
  private readonly service = inject(AreaService);
  private readonly noteService = inject(NoteService);
  private readonly timeBlocks = inject(TimeBlockActions);
  private readonly confirmation = inject(ConfirmationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required(AreaDialogComponent);

  protected readonly area = signal<AreaDetail | null>(null);
  protected readonly state = signal<'loading' | 'found' | 'missing'>('loading');
  protected readonly notes = signal<Note[]>([]);
  protected readonly moving = signal(false);
  protected readonly moveTarget = signal<string | null>(null);

  protected readonly color = computed(() => {
    const a = this.area();
    return a ? areaTone(a.color ?? [...a.path].reverse().find((crumb) => crumb.color)?.color) : null;
  });

  protected readonly iconClass = computed(() => `icon ${areaIconClass(this.area()?.icon)}`);

  protected readonly newChildLabel = computed(() => {
    const kind = this.area()?.suggestedChildKind;
    return kind ? `Nuevo ${kind.toLowerCase()}` : 'Nuevo hijo';
  });

  protected readonly childrenTitle = computed(() => {
    const kinds = new Set(this.area()?.children.map((child) => child.kind).filter(Boolean));
    return kinds.size === 1 ? pluralize([...kinds][0]!) : 'Contenido';
  });

  protected readonly moveTargets = computed(() => {
    const a = this.area();
    return a ? this.store.moveTargets(a.id) : [];
  });

  protected readonly menuItems = computed<MenuItem[]>(() => {
    const a = this.area();
    if (!a) return [];
    const items: MenuItem[] = [];
    if (!a.archived) {
      items.push(
        { label: this.newChildLabel(), icon: 'pi pi-plus', command: () => this.createChild() },
        { label: 'Editar', icon: 'pi pi-pencil', command: () => this.edit() },
        { label: 'Mover', icon: 'pi pi-arrows-alt', command: () => this.openMove() },
        { label: 'Archivar', icon: 'pi pi-inbox', command: () => void this.archive() },
      );
    } else {
      items.push({ label: 'Restaurar', icon: 'pi pi-undo', command: () => void this.restore() });
    }
    items.push({ separator: true }, { label: 'Eliminar', icon: 'pi pi-trash', command: () => void this.confirmDelete() });
    return items;
  });

  constructor() {
    // Solo corre la última recarga registrada: la página recarga a la vez sus dos secciones.
    onPullToRefresh(() => {
      const id = this.area()?.id;
      return id && Promise.all([this.tasksStore.load(id), this.goalsStore.load(id)]);
    });
    onFocusChange(() => {
      const id = this.area()?.id;
      if (id) void this.tasksStore.load(id);
    });
    void this.store.ensureLoaded();
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id) void this.load(id);
    });
  }

  private async load(id: string): Promise<void> {
    if (this.area()?.id !== id) {
      this.area.set(null);
      this.state.set('loading');
    }
    try {
      const area = await firstValueFrom(this.service.get(id));
      this.area.set(area);
      this.state.set('found');
      this.store.reveal(id);
      void this.tasksStore.load(id);
      void this.goalsStore.load(id);
      void this.loadNotes(id);
    } catch (err) {
      if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 400)) {
        this.state.set('missing');
      }
    }
  }

  private async loadNotes(id: string): Promise<void> {
    try {
      const page = await firstValueFrom(this.noteService.search({ areaId: id, status: ALL_NOTE_STATUSES, pageSize: 50 }));
      this.notes.set(page.items);
    } catch {
      this.notes.set([]);
    }
  }

  private reload(): void {
    const a = this.area();
    if (a) void this.load(a.id);
  }

  protected createChild(): void {
    const a = this.area();
    if (a) this.dialog().open({ mode: 'create', parentId: a.id, suggestedKind: a.suggestedChildKind });
  }

  protected edit(): void {
    const a = this.area();
    if (a) this.dialog().open({ mode: 'edit', area: a });
  }

  protected afterDialog(id: string): void {
    if (id === this.area()?.id) {
      this.reload();
    } else {
      void this.router.navigate(['/app/ambitos', id]);
    }
  }

  protected openMove(): void {
    this.moveTarget.set(this.area()?.parentId ?? null);
    this.moving.set(true);
  }

  protected async move(): Promise<void> {
    const a = this.area();
    if (!a) return;
    try {
      await this.store.move(a.id, this.moveTarget());
      this.moving.set(false);
      this.reload();
    } catch {
      // El store ya mostró el error; el diálogo sigue abierto.
    }
  }

  protected async archive(): Promise<void> {
    const a = this.area();
    if (!a) return;
    try {
      await this.store.archive(a.id);
      this.reload();
    } catch {
      // El store ya mostró el error.
    }
  }

  protected async restore(): Promise<void> {
    const a = this.area();
    if (!a) return;
    try {
      await this.store.restore(a.id);
      this.reload();
    } catch {
      // El store ya mostró el error.
    }
  }

  /** specs/web-experience «Destructive actions require confirmation». */
  protected async confirmDelete(): Promise<void> {
    const a = this.area();
    if (!a) return;
    const warning = await this.timeBlocks.deleteAreaWarning(a.id);
    if (this.area()?.id !== a.id) return;
    this.confirmation.confirm({
      header: 'Eliminar',
      message: `«${a.name}» se eliminará definitivamente. Solo se puede si está vacío; sus notas se conservan sin elemento.${warning} ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.delete(a),
    });
  }

  private async delete(area: AreaDetail): Promise<void> {
    try {
      await this.store.delete(area.id);
      await this.router.navigate(area.parentId ? ['/app/ambitos', area.parentId] : ['/app/ambitos']);
    } catch {
      // El store ya mostró el mensaje del servidor («tiene contenido…»).
    }
  }

  protected createNote(): void {
    const a = this.area();
    if (a) void this.router.navigate(['/app/notes'], { queryParams: { compose: 1, area: a.id } });
  }

  protected childColor(child: AreaNode): string | null {
    return areaTone(child.color) ?? this.color();
  }

  protected childIcon(child: AreaNode): string {
    return areaIconClass(child.icon);
  }

  /** Se ve al momento; si el servidor lo rechaza, el store avisa y se recarga la página. */
  protected async reorderChildren(event: CdkDragDrop<unknown>): Promise<void> {
    const a = this.area();
    if (!a || event.previousIndex === event.currentIndex) return;
    const children = [...a.children];
    moveItemInArray(children, event.previousIndex, event.currentIndex);
    this.area.set({ ...a, children });
    if (!(await this.store.reorder(a.id, children.map((child) => child.id)))) this.reload();
  }

  protected progress(child: AreaNode): number {
    return child.total === 0 ? 0 : Math.round((child.done / child.total) * 100);
  }

  protected noteTitle(note: Note): string {
    return note.title || note.metadataTitle || (note.content.length > 80 ? `${note.content.slice(0, 80)}…` : note.content);
  }
}

/** «Proyecto» → «Proyectos», «Cliente» → «Clientes»; suficiente para los títulos de sección. */
function pluralize(word: string): string {
  if (/[aeiouáéó]$/i.test(word)) return `${word}s`;
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  return `${word}es`;
}
