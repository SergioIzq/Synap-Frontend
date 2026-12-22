import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { InputTextModule } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { SelectButtonModule } from 'primeng/selectbutton';
import { MultiSelectModule } from 'primeng/multiselect';
import { PopoverModule } from 'primeng/popover';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { ConfirmationService } from 'primeng/api';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { SwipeDeleteDirective } from '../../../shared/directives/swipe-delete.directive';
import {
  NOTE_STATUSES,
  NOTE_STATUS_LABELS,
  NoteStatusFilterValue,
  NoteType,
  WORK_STATUS_FILTER,
} from '../../../core/models';
import { DEFAULT_QUERY, NotesQuery, NotesStore, PAGE_SIZE_OPTIONS } from '../store/notes.store';
import { NoteCardComponent } from '../components/note-card.component';
import { NoteComposerComponent } from '../components/note-composer.component';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

const NOTE_TYPES: readonly NoteType[] = ['text', 'codeSnippet', 'bookmark'];

const STATUS_FILTER_VALUES: readonly NoteStatusFilterValue[] = [...NOTE_STATUSES, 'none'];

/**
 * Keeps the canonical order and drops anything unknown, so two selections of the same statuses -
 * from the URL or from the filter control - compare equal.
 */
function canonicalStatus(values: readonly string[]): readonly NoteStatusFilterValue[] {
  return STATUS_FILTER_VALUES.filter((v) => values.includes(v));
}

/** Unknown values are dropped rather than failing the whole URL, like the type param already is. */
function statusFromParam(value: string | null): readonly NoteStatusFilterValue[] {
  if (!value) return [];
  return canonicalStatus(value.split(',').map((v) => v.trim()));
}

/** Reads the list's URL (`?q=&tag=&type=&status=&page=&size=`), clamping anything invalid to its default. */
export function queryFromParams(params: ParamMap): NotesQuery {
  const type = params.get('type') as NoteType | null;
  const page = Number(params.get('page'));
  const size = Number(params.get('size'));
  return {
    term: params.get('q')?.trim() || null,
    tag: params.get('tag') || null,
    type: type && NOTE_TYPES.includes(type) ? type : null,
    status: statusFromParam(params.get('status')),
    page: Number.isInteger(page) && page >= 1 ? page : DEFAULT_QUERY.page,
    pageSize: (PAGE_SIZE_OPTIONS as readonly number[]).includes(size) ? size : DEFAULT_QUERY.pageSize,
  };
}

/** Only non-default values end up in the URL; null removes a param when merging. */
export function paramsFromQuery(query: NotesQuery): Params {
  return {
    q: query.term || null,
    tag: query.tag || null,
    type: query.type || null,
    status: query.status.length ? query.status.join(',') : null,
    page: query.page !== DEFAULT_QUERY.page ? query.page : null,
    size: query.pageSize !== DEFAULT_QUERY.pageSize ? query.pageSize : null,
  };
}

function sameQuery(a: NotesQuery, b: NotesQuery): boolean {
  return (
    a.term === b.term &&
    a.tag === b.tag &&
    a.type === b.type &&
    a.status.join(',') === b.status.join(',') &&
    a.page === b.page &&
    a.pageSize === b.pageSize
  );
}

@Component({
  selector: 'app-notes-list-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ReactiveFormsModule,
    InputTextModule,
    ButtonModule,
    SelectModule,
    MessageModule,
    SkeletonModule,
    SelectButtonModule,
    MultiSelectModule,
    PaginatorModule,
    PopoverModule,
    PageHeaderComponent,
    FormsModule,
    NoteCardComponent,
    NoteComposerComponent,
    RouterLink,
    SwipeDeleteDirective,
  ],
  styles: [`
    :host { display: block; container-type: inline-size; }
    app-page-header { margin-bottom: 1.5rem; }

    /* Buscar y filtrar, en una fila si caben. */
    .find { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-bottom: 1.25rem; }
    .search-input { flex: 1 1 16rem; min-width: 0; }
    .badge {
      min-width: 1.3rem; padding: 0 0.35rem; border-radius: var(--synap-radius-pill);
      background: var(--p-primary-color); color: var(--p-primary-contrast-color);
      font-size: var(--synap-text-xs); font-weight: 700; line-height: 1.3rem; text-align: center;
    }

    .filters { display: grid; gap: 1rem; width: min(20rem, calc(100vw - 3rem)); }
    .filters label, .filters .label { display: block; margin-bottom: 0.35rem; font-size: var(--synap-text-sm); font-weight: 600; }
    .filters p-select, .filters p-multiselect, .filters ::ng-deep .p-select, .filters ::ng-deep .p-multiselect { width: 100%; }
    .filters .work { display: block; margin-top: 0.4rem; }

    /*
     * specs/web-experience «Notas en mosaico»: columnas de CSS, así que se lee y se tabula bajando
     * por cada una.
     */
    .wall { columns: 1; column-gap: 1.1rem; }
    .wall > * { break-inside: avoid; margin-bottom: 1.1rem; }
    @container (min-width: 600px) { .wall { columns: 2; } }
    @container (min-width: 960px) { .wall { columns: 3; } }

    .pager { padding: 0.5rem 0 1rem; }
    .pager ::ng-deep .p-paginator { background: transparent; flex-wrap: wrap; row-gap: 0.25rem; }
    .pager ::ng-deep .p-paginator-current { width: 100%; justify-content: center; text-align: center; order: 9; }

    @media (max-width: 767px) {
      .search-input { flex-basis: 8rem; }
      .types { order: 1; max-width: 100%; overflow-x: auto; }
    }
  `],
  template: `
    <app-page-header heading="Notas" [intro]="countLabel()" />

    <!-- Composer (specs/knowledge-vault "Capture a note": title, tags and type in one step) -->
    <app-note-composer />

    <div class="find" #listTop>
      <input
        #searchInput
        pInputText
        class="search-input"
        type="search"
        [formControl]="searchForm.controls.term"
        [placeholder]="narrow() ? 'Buscar notas…' : 'Buscar notas… (pulsa /)'"
        aria-label="Buscar notas"
        aria-keyshortcuts="/"
        (input)="submitSearch()"
      />
      <p-selectbutton
        class="types"
        [options]="typeOptions"
        [ngModel]="notesStore.type()"
        (ngModelChange)="changeType($event)"
        optionLabel="label"
        optionValue="value"
        [allowEmpty]="false"
        size="small"
        aria-label="Filtrar por tipo"
      />
      <p-button severity="secondary" [ariaLabel]="filtersLabel()" (onClick)="filters.toggle($event)">
        <i class="pi pi-sliders-h" aria-hidden="true"></i>
        Filtros
        @if (activeFilters()) { <span class="badge" aria-hidden="true">{{ activeFilters() }}</span> }
      </p-button>
      @if (notesStore.tag(); as tag) {
        <p-button
          icon="pi pi-sparkles"
          [label]="'Preguntar sobre #' + tag"
          severity="secondary"
          [text]="true"
          routerLink="/app/assistant"
          [queryParams]="{ tag: tag }"
        />
      }
    </div>

    <p-popover #filters ariaLabel="Filtros de notas">
      <div class="filters">
        <div>
          <!-- Several statuses at once, "sin estado" among them (note-status design.md Decision 4). -->
          <span class="label" aria-hidden="true">Estado</span>
          <p-multiselect
            [options]="statusOptions"
            [ngModel]="statusSelection()"
            (ngModelChange)="changeStatus($event)"
            optionLabel="label"
            optionValue="value"
            placeholder="Cualquier estado"
            [filter]="false"
            [showToggleAll]="false"
            [showClear]="true"
            ariaLabel="Filtrar por estado"
          />
          <p-button
            class="work"
            label="Mis tareas"
            icon="pi pi-list-check"
            size="small"
            severity="secondary"
            [text]="true"
            [disabled]="onlyWorkSelected()"
            ariaLabel="Filtrar por mis tareas: pendientes, en desarrollo y pausadas"
            (onClick)="selectWorkStatuses()"
          />
        </div>
        <div>
          <span class="label" aria-hidden="true">Etiqueta</span>
          <p-select
            [formControl]="searchForm.controls.tag"
            [options]="tagOptions()"
            optionLabel="label"
            optionValue="value"
            placeholder="Todas las etiquetas"
            ariaLabel="Filtrar por etiqueta"
            (onChange)="submitSearch()"
          />
        </div>
        <p-button label="Quitar filtros" icon="pi pi-filter-slash" size="small" severity="secondary" [disabled]="!hasFilters()" (onClick)="clearFilters(); filters.hide()" />
      </div>
    </p-popover>

    @if (notesStore.error()) {
      <p-message severity="error" styleClass="w-full" style="margin-bottom: 1rem">
        {{ notesStore.error() }}
      </p-message>
    }

    @if (notesStore.loading()) {
      <div class="wall">
        <p-skeleton height="9rem" borderRadius="16px" />
        <p-skeleton height="9rem" borderRadius="16px" />
        <p-skeleton height="9rem" borderRadius="16px" />
      </div>
    } @else if (notesStore.error()) {
      <!-- Load failed: the message above explains it - never claim the vault is empty. -->
    } @else if (notesStore.notes().length === 0 && hasFilters()) {
      <div class="empty-block">
        <i class="pi pi-search"></i>
        <h2>Sin resultados</h2>
        <p>Ninguna nota coincide con tu búsqueda.</p>
        <p-button label="Limpiar filtros" icon="pi pi-filter-slash" severity="secondary" [outlined]="true" (onClick)="clearFilters()" />
      </div>
    } @else if (notesStore.notes().length === 0) {
      <div class="empty-block">
        <i class="pi pi-lightbulb"></i>
        <h2>Tu segundo cerebro está vacío</h2>
        <p>Escribe arriba una idea, un fragmento de código o pega un enlace. Synap lo guarda y lo conecta con el resto.</p>
        <p-button label="Capturar la primera nota" icon="pi pi-pencil" (onClick)="focusCapture()" />
      </div>
    } @else {
      <div class="wall">
        @for (note of notesStore.notes(); track note.id) {
          <app-note-card [note]="note" swipeDelete (swipeDelete)="confirmDelete(note.id)" />
        }
      </div>
    }

    <!-- Page controls (fix-notes-list): hidden when everything fits on one page. -->
    @if (!notesStore.error() && notesStore.pageCount() > 1) {
      <nav class="pager" aria-label="Paginación de notas">
        <p-paginator
          [first]="(notesStore.page() - 1) * notesStore.pageSize()"
          [rows]="notesStore.pageSize()"
          [totalRecords]="notesStore.totalCount()"
          [rowsPerPageOptions]="pageSizeOptions"
          [pageLinkSize]="narrow() ? 3 : 5"
          [showCurrentPageReport]="true"
          currentPageReportTemplate="Mostrando {first}–{last} de {totalRecords}"
          (onPageChange)="changePage($event)"
        />
      </nav>
    }
  `,
})
export class NotesListPage implements OnInit, AfterViewInit {
  protected readonly notesStore = inject(NotesStore);
  private readonly formBuilder = inject(FormBuilder);

  protected readonly searchForm = this.formBuilder.nonNullable.group({ term: [''], tag: [''] });
  protected readonly pageSizeOptions = [...PAGE_SIZE_OPTIONS];

  @ViewChild('searchInput') private searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('listTop') private listTop?: ElementRef<HTMLElement>;
  @ViewChild(NoteComposerComponent) private composer?: NoteComposerComponent;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmation = inject(ConfirmationService);

  /** Deslizar una nota en el móvil: la misma confirmación que en su detalle (specs/experiencia-movil). */
  protected confirmDelete(id: string): void {
    this.confirmation.confirm({
      header: 'Eliminar nota',
      message: 'La nota se eliminará definitivamente. ¿Continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      // El store ya avisa del resultado; aquí solo hay que no dejar la promesa sin capturar.
      accept: () => void this.notesStore.delete(id).catch(() => undefined),
    });
  }

  /** Fewer page links on phones so the controls fit at 360px. */
  protected readonly narrow = signal(false);

  constructor() {
    onPullToRefresh(() => this.notesStore.refresh());
    // The URL drives the list, but the store can settle on another page than the one asked
    // for (a page past the last one, a deleted note, a new note on page 1): mirror that back
    // without adding a history entry.
    effect(() => {
      const shown = this.notesStore.query();
      if (this.notesStore.loading()) return;
      untracked(() => {
        if (!sameQuery(shown, queryFromParams(this.route.snapshot.queryParamMap))) {
          void this.navigate(shown, true);
        }
      });
    });

    if (typeof matchMedia !== 'undefined') {
      const mobile = matchMedia('(max-width: 767px)');
      this.narrow.set(mobile.matches);
      const onChange = (e: MediaQueryListEvent) => this.narrow.set(e.matches);
      mobile.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => mobile.removeEventListener('change', onChange));
    }
  }

  protected readonly typeOptions: { label: string; value: NoteType | null }[] = [
    { label: 'Todas', value: null },
    { label: 'Texto', value: 'text' },
    { label: 'Código', value: 'codeSnippet' },
    { label: 'Enlaces', value: 'bookmark' },
  ];

  /** The four statuses plus the notes that carry none - the reference library. */
  protected readonly statusOptions: { label: string; value: NoteStatusFilterValue }[] = [
    ...NOTE_STATUSES.map((value) => ({ label: NOTE_STATUS_LABELS[value], value: value as NoteStatusFilterValue })),
    { label: 'Sin estado', value: 'none' },
  ];

  /** p-multiselect writes to the array it is given, so it gets a copy of the store's selection. */
  protected readonly statusSelection = computed<NoteStatusFilterValue[]>(() => [...this.notesStore.status()]);

  /** Whether the "Mis tareas" shortcut is already what is selected. */
  protected readonly onlyWorkSelected = computed(
    () => this.notesStore.status().join(',') === WORK_STATUS_FILTER.join(','),
  );

  protected readonly hasFilters = computed(
    () =>
      !!this.notesStore.searchTerm() ||
      !!this.notesStore.tag() ||
      !!this.notesStore.type() ||
      this.notesStore.status().length > 0,
  );

  /** Los que quedan dentro de «Filtros»; el texto y el tipo ya se ven en la fila. */
  protected readonly activeFilters = computed(
    () => (this.notesStore.status().length > 0 ? 1 : 0) + (this.notesStore.tag() ? 1 : 0),
  );
  protected readonly filtersLabel = computed(() => {
    const active = this.activeFilters();
    return active === 0 ? 'Filtros' : `Filtros, ${active} ${active === 1 ? 'activo' : 'activos'}`;
  });

  protected readonly countLabel = computed(() => {
    const total = this.notesStore.totalCount();
    if (this.notesStore.loading() || total === 0) return '\u00a0';
    const notes = `${total} ${total === 1 ? 'nota' : 'notas'}`;
    return this.hasFilters() ? `${notes} con estos filtros` : notes;
  });

  /** "/" focuses search - unless the user is already typing somewhere. */
  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;

    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;

    event.preventDefault();
    this.searchInput?.nativeElement.focus();
  }

  protected clearFilters(): void {
    this.searchForm.reset({ term: '', tag: '' });
    void this.navigate({ ...this.notesStore.query(), term: null, tag: null, type: null, status: [], page: 1 });
  }

  protected changeType(type: NoteType | null): void {
    void this.navigate({ ...this.formFilters(), type, page: 1 });
  }

  /** An empty selection means the API's default: everything live, completed left out. */
  protected changeStatus(status: readonly NoteStatusFilterValue[] | null): void {
    void this.navigate({ ...this.formFilters(), status: canonicalStatus(status ?? []), page: 1 });
  }

  protected selectWorkStatuses(): void {
    this.changeStatus(WORK_STATUS_FILTER);
  }

  protected changePage(event: PaginatorState): void {
    const current = this.notesStore.query();
    const pageSize = event.rows ?? current.pageSize;
    // A new page size starts over at page 1: the old page number means other notes now.
    const page = pageSize !== current.pageSize ? 1 : (event.page ?? 0) + 1;
    if (page === current.page && pageSize === current.pageSize) return;

    void this.navigate({ ...current, page, pageSize }).then(() =>
      this.listTop?.nativeElement.scrollIntoView({ block: 'start' }),
    );
  }

  protected focusCapture(): void {
    this.composer?.open();
  }

  protected tagOptions() {
    return [
      { label: 'Todas las etiquetas', value: '' },
      ...this.notesStore.allTags().map((t) => ({ label: `#${t}`, value: t })),
    ];
  }

  ngOnInit(): void {
    // Every URL change (typing a filter, a page, Back/Forward, a shared link) loads that page;
    // the first emission always loads, so the list is fresh when coming back to it.
    let first = true;
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const query = queryFromParams(params);
      this.searchForm.setValue({ term: query.term ?? '', tag: query.tag ?? '' }, { emitEvent: false });
      if (first || !sameQuery(query, this.notesStore.query())) {
        void this.notesStore.search(query);
      }
      first = false;
    });
    void this.notesStore.loadTags();
  }

  ngAfterViewInit(): void {
    // "n" shortcut / links land here with ?compose=1: open the composer, then drop the flag so
    // a reload or Back doesn't reopen it.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (params.get('compose') !== '1') return;
      // ?area=<id> llega desde «Nueva nota» en la página de un elemento (ambitos-y-tareas).
      this.composer?.open(params.get('area'));
      void this.router.navigate([], { queryParams: { compose: null, area: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }

  submitSearch(): void {
    // Typing replaces the history entry instead of adding one per keystroke.
    void this.navigate({ ...this.formFilters(), type: this.notesStore.type(), page: 1 }, true);
  }

  /** The search box and tag select as filters, keeping the current page size. */
  private formFilters(): NotesQuery {
    const { term, tag } = this.searchForm.getRawValue();
    return { ...this.notesStore.query(), term: term.trim() || null, tag: tag || null };
  }

  private navigate(query: NotesQuery, replaceUrl = false): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: paramsFromQuery(query),
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
}
