import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, map } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTagsModule } from 'primeng/inputtags';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { Note, NoteType, RelatedNote } from '../../../core/models';
import { pollUntilReady } from '../../../core/utils/poll';
import { wideHost } from '../../../core/utils/wide-host';
import { NoteService } from '../../../core/services/api/note.service';
import { MarkdownService } from '../../../core/services/markdown.service';
import { NotificationService } from '../../../core/services/notification.service';
import { formatDateTime, parseApiDate } from '../../../core/utils/dates';
import { RelativeTimePipe } from '../../../shared/pipes/relative-time.pipe';
import { NotesStore } from '../store/notes.store';
import { tagSuggestions } from '../../../shared/tag-suggestions';
import { NoteRemindersComponent } from '../../reminders/components/note-reminders.component';
import { NoteStatusControlComponent } from '../components/note-status-control.component';
import { AreaPickerComponent } from '../../areas/components/area-picker.component';
import { AreasStore } from '../../areas/store/areas.store';

const TYPE_META: Record<NoteType, { icon: string; label: string }> = {
  text: { icon: 'pi pi-align-left', label: 'Texto' },
  codeSnippet: { icon: 'pi pi-code', label: 'Código' },
  bookmark: { icon: 'pi pi-link', label: 'Enlace' },
};

@Component({
  selector: 'app-note-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputTagsModule,
    InputTextModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    TextareaModule,
    RelativeTimePipe,
    NoteRemindersComponent,
    NoteStatusControlComponent,
    NgTemplateOutlet,
    AreaPickerComponent,
  ],
  styles: [`
    :host { display: block; }

    /*
     * specs/web-experience «Las páginas de escritorio aprovechan el ancho y la altura»
     * (aprovechar-ancho-escritorio D5): en lectura y con sitio, el contenido a lo ancho y sus datos
     * (tipo, estado, fechas, elemento y etiquetas) en una columna lateral.
     */
    .layout.wide { display: grid; grid-template-columns: minmax(0, 1fr) 18rem; gap: 1.5rem; align-items: start; }
    .side { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
    .side .sheet { padding: 1rem 1.1rem; }
    .side .meta { flex-direction: column; align-items: flex-start; margin-bottom: 0.9rem; }
    .side .area-row { margin: 0 0 0.25rem; flex-wrap: wrap; }
    .side .tags { margin-top: 0.75rem; }
    .markdown-body { max-width: 80ch; }

    .toolbar { display: flex; align-items: center; gap: 0.25rem; margin-bottom: 1rem; }
    .toolbar .spacer { flex: 1; }

    .sheet {
      padding: 1.25rem 1.4rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
    }

    h1 { margin: 0 0 0.6rem; font-size: 2rem; font-weight: 800; letter-spacing: -0.035em; line-height: 1.15; text-wrap: balance; overflow-wrap: anywhere; }
    h1.untitled { color: var(--p-text-muted-color); font-weight: 500; }

    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 0.9rem;
      margin-bottom: 1.1rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);

      .type { color: var(--p-primary-color); font-weight: 600; }
      i { margin-right: 0.25rem; }
      app-note-status-control i { margin-right: 0; }
    }

    .area-row {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: -0.6rem 0 1rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);
      min-width: 0;

      a { color: inherit; overflow-wrap: anywhere; }
      a:hover { color: var(--p-text-color); }
      .area-picker { flex: 1; max-width: 360px; }
    }

    pre {
      margin: 0;
      padding: 1rem;
      overflow-x: auto;
      font-size: var(--synap-text-sm);
      font-family: var(--synap-font-mono, monospace);
      /* Siempre oscuro, como la tarjeta de código: el resaltado (github-dark) está hecho para eso. */
      color-scheme: dark;
      background: var(--synap-code-card-bg);
      color: var(--p-text-color);
      border-radius: var(--synap-radius-control);
    }

    .bookmark img { max-width: 100%; max-height: 220px; object-fit: cover; border-radius: var(--synap-radius-control); margin-bottom: 0.75rem; }
    .bookmark h2 { margin: 0 0 0.35rem; font-size: var(--synap-text-lg); }
    .bookmark a { overflow-wrap: anywhere; }

    .tags { margin-top: 1.1rem; display: flex; flex-wrap: wrap; gap: 0.35rem; }

    .edit-form { display: grid; gap: 0.75rem; }
    .edit-form textarea { min-height: 240px; font-family: inherit; }
    .edit-actions { display: flex; justify-content: flex-end; align-items: center; gap: 0.5rem; }
    .hint { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); margin-right: auto; }

    .related { margin-top: 1.5rem; }
    .related h2 { margin: 0 0 0.5rem; font-size: var(--synap-text-md); }
    .related a { display: block; padding: 0.35rem 0; font-size: var(--synap-text-sm); color: var(--p-primary-color); text-decoration: none; }
    .related a:hover { text-decoration: underline; }

    .tag-ask { display: inline-flex; align-items: center; gap: 0.1rem; }
    .tag-ask ::ng-deep .p-button { width: 1.75rem; height: 1.75rem; }
    .ai-hint { display: block; margin: -0.5rem 0 1rem; text-align: right; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    @media (max-width: 767px) {
      .sheet { padding: 1rem; }
      .hint { display: none; }
      /* Icon only on phones: the toolbar must fit at 360px. */
      .ask-ai ::ng-deep .p-button-label { display: none; }
    }
  `],
  template: `
    <div class="toolbar">
      <p-button routerLink="/app/notes" icon="pi pi-arrow-left" label="Notas" severity="secondary" [text]="true" />
      <span class="spacer"></span>
      @if (note(); as n) {
        @if (!editing()) {
          <!-- scoped-assistant: bookmarks only hold their link, so they can't be asked about yet -->
          <p-button
            class="ask-ai"
            icon="pi pi-sparkles"
            label="Preguntar a la IA"
            severity="secondary"
            [outlined]="true"
            size="small"
            [ariaLabel]="n.type === 'bookmark' ? 'Preguntar a la IA (no disponible para enlaces)' : 'Preguntar a la IA sobre esta nota'"
            [disabled]="n.type === 'bookmark'"
            [routerLink]="n.type === 'bookmark' ? null : '/app/assistant'"
            [queryParams]="{ note: n.id }"
          />
          <p-button icon="pi pi-copy" severity="secondary" [text]="true" ariaLabel="Copiar contenido" (onClick)="copy(n)" />
          <p-button icon="pi pi-pencil" severity="secondary" [text]="true" ariaLabel="Editar nota" (onClick)="startEdit(n)" />
          <p-button icon="pi pi-trash" severity="danger" [text]="true" ariaLabel="Eliminar nota" (onClick)="confirmDelete()" />
        }
      }
    </div>

    @if (note(); as n) {
      @if (n.type === 'bookmark' && !editing()) {
        <small class="ai-hint">Podrás preguntar a la IA sobre enlaces cuando Synap pueda leer el contenido del artículo.</small>
      }
      <ng-template #metaBlock let-n>
          <div class="meta">
            <span class="type"><i [class]="meta(n).icon"></i>{{ meta(n).label }}</span>
            <app-note-status-control [note]="n" [heading]="displayTitle(n) ?? 'la nota'" />
            <span [title]="fullDate(n.createdAt)"><i class="pi pi-calendar"></i>Creada {{ n.createdAt | relativeTime }}</span>
            @if (wasEdited(n)) {
              <span [title]="fullDate(n.updatedAt)"><i class="pi pi-pencil"></i>Editada {{ n.updatedAt | relativeTime }}</span>
            }
          </div>
      </ng-template>

      <ng-template #areaBlock let-n>
          <!-- specs/knowledge-vault «Elegir el elemento de una nota». -->
          <div class="area-row">
            @if (editingArea()) {
              <app-area-picker class="area-picker" [options]="areas.options()" [value]="n.areaId ?? null" (valueChange)="setArea(n, $event)" size="small" placeholder="Sin elemento" />
              <p-button icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Cerrar" (onClick)="editingArea.set(false)" />
            } @else if (n.areaId) {
              <i class="pi pi-folder"></i>
              <a [routerLink]="['/app/ambitos', n.areaId]">{{ areaPath(n) }}</a>
              <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Cambiar elemento" (onClick)="editArea()" />
            } @else {
              <p-button label="Asignar a un elemento" icon="pi pi-folder" size="small" severity="secondary" [text]="true" (onClick)="editArea()" />
            }
          </div>
      </ng-template>

      <ng-template #tagsBlock let-n>
          @if (n.tags.length > 0) {
            <div class="tags">
              @for (tag of n.tags; track tag) {
                <span class="tag-ask">
                  <p-tag [value]="'#' + tag" severity="secondary" />
                  <p-button
                    icon="pi pi-sparkles"
                    severity="secondary"
                    [text]="true"
                    [rounded]="true"
                    size="small"
                    [ariaLabel]="'Preguntar sobre #' + tag"
                    routerLink="/app/assistant"
                    [queryParams]="{ tag: tag }"
                  />
                </span>
              }
            </div>
          }
      </ng-template>

      <div class="layout" [class.wide]="wide()">
      <div class="main">
      <article class="sheet">
        @if (editing()) {
          <form class="edit-form" [formGroup]="editForm" (ngSubmit)="save(n)" (keydown)="onEditKeydown($event, n)">
            <input pInputText formControlName="title" placeholder="Título (opcional)" aria-label="Título" maxlength="200" />
            <textarea pTextarea formControlName="content" [autoResize]="true" rows="10" aria-label="Contenido"></textarea>
            @if (n.tags.length > 0) {
              <div class="tags" style="margin-top: 0">
                @for (tag of n.tags; track tag) {
                  <p-tag [value]="'#' + tag" severity="secondary" />
                }
              </div>
            }
            <p-inputtags
              formControlName="newTags"
              [suggestions]="tags.suggestions()"
              (input)="tags.onInput($event)"
              [typeahead]="true"
              [addOnBlur]="true"
              delimiter=","
              placeholder="Añadir etiquetas: escribe y pulsa Enter"
              ariaLabel="Añadir etiquetas"
              styleClass="w-full"
            />
            <div class="edit-actions">
              <span class="hint">Ctrl/⌘ + Enter para guardar · Esc para cancelar</span>
              <p-button type="button" label="Cancelar" severity="secondary" [text]="true" (onClick)="editing.set(false)" />
              <p-button type="submit" label="Guardar" icon="pi pi-check" [loading]="saving()" [disabled]="!editForm.getRawValue().content.trim()" />
            </div>
          </form>
        } @else {
          <h1 [class.untitled]="!displayTitle(n)">{{ displayTitle(n) ?? 'Sin título' }}</h1>
          @if (!wide()) {
            <ng-container *ngTemplateOutlet="metaBlock; context: { $implicit: n }" />
          }

          @if (!wide()) {
            <ng-container *ngTemplateOutlet="areaBlock; context: { $implicit: n }" />
          }

          @switch (n.type) {
            @case ('codeSnippet') {
              <pre><code [innerHTML]="highlightedContent()"></code></pre>
            }
            @case ('bookmark') {
              <div class="bookmark">
                @if (n.metadataImageUrl) {
                  <img [src]="n.metadataImageUrl" alt="" />
                }
                @if (n.metadataDescription) {
                  <p>{{ n.metadataDescription }}</p>
                }
                <a [href]="n.content" target="_blank" rel="noopener">{{ n.content }} <i class="pi pi-external-link" style="font-size: var(--synap-text-xs)"></i></a>
              </div>
            }
            @default {
              <!-- Markdown rendered via MarkdownService; content is from our own trusted backend -->
              <div class="markdown-body" [innerHTML]="renderedMarkdown()"></div>
            }
          }

          @if (!wide()) {
            <ng-container *ngTemplateOutlet="tagsBlock; context: { $implicit: n }" />
          }
        }
      </article>

      @if (!editing()) {
        <app-note-reminders [noteId]="n.id" />
      }
      </div>

      @if (wide()) {
        <aside class="side" aria-label="Datos de la nota">
          <div class="sheet">
            <ng-container *ngTemplateOutlet="metaBlock; context: { $implicit: n }" />
            <ng-container *ngTemplateOutlet="areaBlock; context: { $implicit: n }" />
            <ng-container *ngTemplateOutlet="tagsBlock; context: { $implicit: n }" />
          </div>
        </aside>
      }
      </div>

      @if ((connections()?.length ?? 0) > 0 && !editing()) {
        <section class="related">
          <h2>Conexiones</h2>
          @for (related of connections()!; track related.id) {
            <a [routerLink]="['/app/notes', related.id]">{{ related.title ?? preview(related.content) }}</a>
          }
        </section>
      }
    } @else if (loading()) {
      <p-skeleton height="2rem" width="60%" styleClass="mb-3" />
      <p-skeleton height="12rem" borderRadius="10px" />
    } @else {
      <div class="empty-block">
        <i class="pi pi-question-circle"></i>
        <h1>Nota no encontrada</h1>
        <p>Puede que se haya eliminado o que el enlace no sea correcto.</p>
        <p-button label="Volver a tus notas" icon="pi pi-arrow-left" routerLink="/app/notes" />
      </div>
    }
  `,
})
export class NoteDetailPage {
  protected readonly notesStore = inject(NotesStore);
  /** En lectura y con sitio para dos columnas (aprovechar-ancho-escritorio D5). */
  private readonly wideHost = wideHost(900);
  protected readonly wide = computed(() => this.wideHost() && !this.editing());
  private readonly noteService = inject(NoteService);
  private readonly markdownService = inject(MarkdownService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly areas = inject(AreasStore);
  protected readonly editingArea = signal(false);

  /** Cancela el sondeo de conexiones activo al cambiar de nota o destruir el componente. */
  private readonly cancelConnections$ = new Subject<void>();

  /** Follows the route: moving to a related note reuses this component with a new id. */
  private readonly newTags = signal<string[]>([]);

  private readonly noteId = toSignal(inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id')!)), {
    requireSync: true,
  });

  protected readonly note = computed(() => this.notesStore.noteById(this.noteId()));
  /** null = sondeo en curso; [] = sin conexiones; [...] = conexiones listas. */
  protected readonly connections = signal<RelatedNote[] | null>(null);
  protected readonly loading = signal(true);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);

  protected readonly editForm = this.formBuilder.nonNullable.group({
    title: [''],
    content: [''],
    newTags: this.formBuilder.nonNullable.control<string[]>([]),
  });

  /** Suggest only tags the note doesn't have yet (existing ones + ones typed in this edit). */
  protected readonly tags = tagSuggestions(
    this.notesStore.allTags,
    computed(() => [...(this.note()?.tags ?? []), ...this.newTags()]),
  );

  // toSafeHtml already calls bypassSecurityTrustHtml; content is from our own trusted backend
  protected readonly renderedMarkdown = computed(() => this.markdownService.toSafeHtml(this.note()?.content ?? ''));
  protected readonly highlightedContent = computed(() => this.markdownService.highlightCode(this.note()?.content ?? ''));

  constructor() {
    // Para mostrar la ruta completa del elemento de la nota.
    void this.areas.ensureLoaded();
    this.destroyRef.onDestroy(() => this.cancelConnections$.complete());

    this.editForm.controls.newTags.valueChanges.pipe(takeUntilDestroyed()).subscribe((tags) => {
      this.newTags.set(tags);
      this.tags.reset(); // PrimeNG clears the field after adding a chip without an input event.
    });

    effect(() => {
      const id = this.noteId();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    this.editing.set(false);
    this.connections.set(null);
    this.cancelConnections$.next(); // cancela el sondeo anterior
    this.loading.set(true);

    // smart-resurfacing Decisión 4: registrar apertura sin bloquear ni propagar error
    this.noteService.markViewed(id).subscribe({ error: () => {} });

    // The list is paged and may be filtered: a note opened from an assistant source, a related
    // note or a direct link is fetched by id when it isn't among the loaded ones.
    await this.notesStore.ensureNote(id);
    this.loading.set(false);

    // smart-resurfacing Decisión 3: conexiones con sondeo, cancelado al cambiar de nota o salir
    pollUntilReady(
      () => this.noteService.getConnections(id),
      (v) => v.status === 'pending',
      this.cancelConnections$,
    ).pipe(takeUntilDestroyed(this.destroyRef))
     .subscribe({
      next: (v) => { if (v.status === 'ready') this.connections.set(v.notes); },
      error: () => this.connections.set([]),
    });
  }

  protected meta(note: Note) {
    return TYPE_META[note.type] ?? TYPE_META.text;
  }

  protected displayTitle(note: Note): string | null {
    return note.title ?? (note.type === 'bookmark' ? note.metadataTitle : null);
  }

  protected wasEdited(note: Note): boolean {
    return parseApiDate(note.updatedAt).getTime() - parseApiDate(note.createdAt).getTime() > 60_000;
  }

  protected fullDate(value: string): string {
    return formatDateTime(value);
  }

  protected startEdit(note: Note): void {
    this.editForm.reset({ title: note.title ?? '', content: note.content, newTags: [] });
    this.newTags.set([]);
    this.tags.reset();
    this.editing.set(true);
  }

  protected onEditKeydown(event: KeyboardEvent, note: Note): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void this.save(note);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editing.set(false);
    }
  }

  async save(note: Note): Promise<void> {
    const { title, content, newTags } = this.editForm.getRawValue();
    if (!content.trim() || this.saving()) return;

    const known = new Set(note.tags.map((t) => t.toLowerCase()));
    const tagsToAdd = newTags.map((t) => t.trim().replace(/^#/, '')).filter((t) => t && !known.has(t.toLowerCase()));

    this.saving.set(true);
    try {
      await this.notesStore.updateWithTags(note.id, { title: title.trim() || null, content }, tagsToAdd);
      this.editing.set(false);
    } catch {
      // Failure already reported as a toast by NotesStore; keep the form open.
    } finally {
      this.saving.set(false);
    }
  }

  /** specs/web-experience "Destructive actions require confirmation". */
  protected confirmDelete(): void {
    this.confirmationService.confirm({
      header: 'Eliminar nota',
      message: 'La nota se eliminará definitivamente. ¿Continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.deleteNote(),
    });
  }

  private async deleteNote(): Promise<void> {
    const note = this.note();
    if (!note) return;

    try {
      await this.notesStore.delete(note.id);
      await this.router.navigateByUrl('/app/notes');
    } catch {
      // Failure already reported as a toast by NotesStore
    }
  }

  protected async copy(note: Note): Promise<void> {
    try {
      await navigator.clipboard.writeText(note.content);
      this.notifications.success('Copiado');
    } catch {
      this.notifications.warn('No se pudo copiar', 'Selecciona el texto y cópialo manualmente.');
    }
  }

  protected editArea(): void {
    void this.areas.ensureLoaded();
    this.editingArea.set(true);
  }

  protected async setArea(note: Note, areaId: string | null): Promise<void> {
    this.editingArea.set(false);
    if ((note.areaId ?? null) === areaId) return;
    try {
      await this.notesStore.setArea(note.id, areaId);
    } catch {
      // NotesStore ya avisó con un toast.
    }
  }

  /** La ruta completa si el elemento está en el árbol; si no (archivado), su nombre. */
  protected areaPath(note: Note): string {
    return this.areas.node(note.areaId)?.path.join(' › ') ?? note.areaName ?? 'Elemento';
  }

  protected preview(content: string): string {
    return content.length > 80 ? content.slice(0, 80) + '…' : content;
  }
}
