import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';
import { Subject, debounceTime, distinctUntilChanged, map } from 'rxjs';
import { JOURNAL_MAX_TEXT, JOURNAL_MOODS, addDays, dayLabel, journalMood } from '../../../core/models';
import { NotificationService } from '../../../core/services/notification.service';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { JournalMonthComponent } from '../components/journal-month.component';
import { JournalStore } from '../store/journal.store';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';

export const JOURNAL_SEARCH_DEBOUNCE_MS = 300;

/**
 * La página «Diario» (specs/diario «[FRONT] Página Diario»). El día abierto va en `?dia=`; sin él,
 * es hoy. Cambiarlo navega, así que `canLeave` protege el borrador igual al cambiar de día, al
 * volver atrás y al salir.
 */
@Component({
  selector: 'app-journal-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, ButtonModule, InputTextModule, JournalMonthComponent, MessageModule, RouterLink, SkeletonModule, TextareaModule],
  providers: [JournalStore],
  host: { '(window:beforeunload)': 'warnUnload($event)' },
  styles: [`
    .page { display: grid; grid-template-columns: minmax(0, 1fr) 19rem; gap: 1.5rem; }
    app-page-header { margin-bottom: 1.5rem; }
    section, aside { display: flex; flex-direction: column; gap: 0.9rem; min-width: 0; }
    .date { display: flex; align-items: center; gap: 0.25rem; }
    .date h2 { margin: 0; flex: 1; min-width: 0; font-size: var(--synap-text-md); text-align: center; scroll-margin-top: 1rem; }
    .date h2::first-letter { text-transform: uppercase; }
    fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
    legend { padding: 0; margin-bottom: 0.35rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .moods { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.35rem; }
    .moods label {
      position: relative; display: flex; flex-direction: column; align-items: center; gap: 0.15rem; padding: 0.4rem 0.1rem;
      border: 1px solid var(--p-content-border-color); border-radius: var(--synap-radius-control);
      font-size: var(--synap-text-xs); text-align: center; cursor: pointer;
    }
    .moods .face { font-size: var(--synap-text-xl); line-height: 1.2; }
    .moods input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
    .moods label:has(input:checked) { border-color: var(--p-primary-color); background: var(--p-highlight-background); font-weight: 600; }
    .moods label:has(input:focus-visible) { outline: 2px solid var(--p-primary-color); outline-offset: 1px; }
    textarea { width: 100%; min-height: 18rem; resize: vertical; line-height: 1.6; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    .state { flex: 1; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    input[type='search'] { width: 100%; }
    .results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
    .results a {
      display: block; padding: 0.5rem 0.6rem; border: 1px solid var(--p-content-border-color); border-radius: var(--synap-radius-control);
      color: inherit; text-decoration: none; font-size: var(--synap-text-sm); overflow-wrap: anywhere;
    }
    .results a:hover { background: var(--p-content-hover-background); }
    .results strong { display: block; }
    .muted { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    @media (max-width: 60rem) { .page { grid-template-columns: minmax(0, 1fr); } }
  `],
  template: `
    <app-page-header heading="Diario" />
    <div class="page">
      <section aria-label="Entrada del día">
        @if (store.day(); as day) {
          <div class="date">
            <p-button icon="pi pi-chevron-left" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Día anterior" (onClick)="go(previous(day))" />
            <h2 #heading>{{ label(day) }}</h2>
            <p-button icon="pi pi-chevron-right" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Día siguiente"
              [disabled]="day >= store.today()!" (onClick)="go(following(day))" />
            @if (day !== store.today()) {
              <p-button label="Hoy" size="small" severity="secondary" [text]="true" (onClick)="go(null)" />
            }
          </div>
        }

        @if (store.dayError(); as error) {
          <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
          <div><p-button label="Reintentar" icon="pi pi-refresh" size="small" severity="secondary" (onClick)="reopen()" /></div>
        } @else if (!store.dayReady()) {
          <p-skeleton height="22rem" />
        } @else {
          <fieldset>
            <legend>¿Cómo fue el día? (opcional)</legend>
            <div class="moods">
              @for (mood of moods; track mood.value) {
                <label>
                  <input type="radio" name="mood" [value]="mood.value" [checked]="store.mood() === mood.value" (change)="store.mood.set(mood.value)" />
                  <span class="face" aria-hidden="true">{{ mood.face }}</span>
                  {{ mood.label }}
                </label>
              }
            </div>
            @if (store.mood()) {
              <p-button label="Quitar ánimo" size="small" severity="secondary" [text]="true" (onClick)="store.mood.set(null)" />
            }
          </fieldset>

          <textarea pTextarea [value]="store.text()" (input)="store.text.set($any($event.target).value)" [attr.maxlength]="maxText"
            placeholder="Qué ha pasado, cómo te has sentido…" aria-label="Texto de la entrada"></textarea>

          @if (store.saveError(); as error) {
            <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
          }

          <div class="actions">
            <p-button label="Guardar" icon="pi pi-check" [loading]="store.busy()"
              [disabled]="!store.dirty() || !store.text().trim()" (onClick)="save()" />
            <span class="state" aria-live="polite">{{ state() }}</span>
            @if (store.entry()) {
              <p-button label="Borrar" icon="pi pi-trash" severity="danger" [text]="true" [disabled]="store.busy()" (onClick)="confirmRemove()" />
            }
          </div>
        }
      </section>

      <aside aria-label="Otros días">
        <input type="search" pInputText placeholder="Buscar en el diario" aria-label="Buscar en el diario"
          [value]="query()" (input)="type($any($event.target).value)" />
        @if (store.searchError(); as error) {
          <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
        }
        @if (store.results(); as results) {
          <p class="muted" aria-live="polite">{{ results.length === 0 ? 'Ninguna entrada contiene ese texto.' : results.length === 1 ? '1 entrada' : results.length + ' entradas' }}</p>
          <ul class="results">
            @for (item of results; track item.day) {
              <li>
                <a routerLink="/app/diario" [queryParams]="{ dia: item.day }">
                  <strong>{{ label(item.day) }}
                    @if (face(item.mood); as mood) { <span role="img" [attr.aria-label]="mood.label">{{ mood.face }}</span> }
                  </strong>
                  {{ item.excerpt }}
                </a>
              </li>
            }
          </ul>
        }

        @if (store.month(); as month) {
          <app-journal-month [month]="month" [today]="store.today()!" [selected]="store.day()" [items]="store.items()"
            (monthChange)="store.showMonth($event)" (daySelect)="go($event)" />
        }
        @if (store.monthError(); as error) {
          <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
        }
      </aside>
    </div>
  `,
})
export class JournalPage {
  protected readonly store = inject(JournalStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly confirmation = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly query = signal('');
  private readonly typed = new Subject<string>();

  protected readonly moods = JOURNAL_MOODS;
  protected readonly maxText = JOURNAL_MAX_TEXT;
  protected readonly label = dayLabel;
  protected readonly face = journalMood;
  protected readonly previous = (day: string) => addDays(day, -1);
  protected readonly following = (day: string) => addDays(day, 1);

  constructor() {
    onPullToRefresh(() => this.store.refresh(this.wanted()));
    this.route.queryParamMap
      .pipe(map((params) => params.get('dia')), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((day) => void this.store.open(day));
    this.typed.pipe(debounceTime(JOURNAL_SEARCH_DEBOUNCE_MS), takeUntilDestroyed()).subscribe((text) => void this.store.search(text));
  }

  /** Sin cambios deja pasar; con cambios, pregunta. Lo usa la ruta (`canDeactivate`). */
  canLeave(): boolean | Promise<boolean> {
    if (!this.store.dirty()) return true;
    return new Promise((resolve) =>
      this.confirmation.confirm({
        header: 'Cambios sin guardar',
        message: 'Lo que has escrito en este día se perderá. ¿Continuar?',
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: 'Descartar',
        rejectLabel: 'Seguir escribiendo',
        acceptButtonProps: { severity: 'danger' },
        rejectButtonProps: { severity: 'secondary', text: true },
        accept: () => resolve(true),
        reject: () => resolve(false),
      }),
    );
  }

  protected warnUnload(event: Event): void {
    if (this.store.dirty()) event.preventDefault();
  }

  protected async go(day: string | null): Promise<void> {
    const dia = day === this.store.today() ? null : day;
    const moved = await this.router.navigate([], { relativeTo: this.route, queryParams: { dia } });
    // En móvil el mes queda debajo del editor: se vuelve a la entrada elegida.
    if (moved) setTimeout(() => this.heading()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
  }

  protected reopen(): void {
    void this.store.open(this.wanted());
  }

  private wanted(): string | null {
    return this.route.snapshot.queryParamMap.get('dia');
  }

  protected type(text: string): void {
    this.query.set(text);
    this.typed.next(text);
  }

  protected state(): string {
    if (this.store.dirty()) return this.store.text().trim() ? 'Cambios sin guardar' : 'Escribe algo para poder guardar';
    return this.store.entry() ? 'Guardado' : '';
  }

  protected async save(): Promise<void> {
    if (await this.store.save()) this.notifications.success('Entrada guardada');
  }

  protected confirmRemove(): void {
    this.confirmation.confirm({
      header: 'Borrar entrada',
      message: `La entrada del ${dayLabel(this.store.day()!)} se borrará definitivamente. ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Borrar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: async () => {
        if (await this.store.remove()) this.notifications.success('Entrada borrada');
      },
    });
  }
}
