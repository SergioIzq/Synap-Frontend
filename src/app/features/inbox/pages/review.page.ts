import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import {
  NOTE_STATUSES,
  NOTE_STATUS_LABELS,
  NoteStatus,
  ReviewNote,
  ReviewStep,
  TaskSummary,
  areaHex,
  formatDueDate,
} from '../../../core/models';
import { formatDateTime } from '../../../core/utils/dates';
import { InboxListComponent } from '../components/inbox-list.component';
import { InboxStore } from '../store/inbox.store';
import { REVIEW_STEPS, ReviewStepKey, ReviewStore } from '../store/review.store';

const STEP_TITLES: Record<ReviewStepKey, string> = {
  inbox: 'Vacía la bandeja',
  overdue: 'Tareas vencidas',
  upcoming: 'Próximos 7 días',
  notes: 'Notas en curso o en pausa',
};

const STEP_HINTS: Record<ReviewStepKey, string> = {
  inbox: 'Decide qué hacer con lo que capturaste desde fuera.',
  overdue: 'Complétalas o pásalas a mañana.',
  upcoming: 'Lo que vence esta semana, por si hay que adelantar algo.',
  notes: '¿Siguen en marcha? Ajusta su estado.',
};

/**
 * La página «Revisión semanal» (specs/revision-semanal «[FRONT] Página Revisión semanal»): los
 * cuatro pasos uno a uno, con avance y retroceso, y «Revisión completada» al final, que la
 * registra y lleva a «Hoy».
 */
@Component({
  selector: 'app-review-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, FormsModule, InboxListComponent, MessageModule, RouterLink, SelectModule, SkeletonModule],
  styles: [`
    .page { padding: 1rem; display: flex; flex-direction: column; gap: 1rem; max-width: 52rem; }
    h2 { margin: 0; font-size: 1.35rem; }
    .last { margin: 0.15rem 0 0; font-size: 0.9rem; color: var(--p-text-muted-color); }

    .steps { display: flex; gap: 0.4rem; list-style: none; margin: 0; padding: 0; flex-wrap: wrap; }
    .steps li {
      font-size: 0.78rem;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      border: 1px solid var(--p-content-border-color);
      color: var(--p-text-muted-color);
    }
    .steps li.current { border-color: var(--p-primary-color); color: var(--p-primary-color); font-weight: 600; }

    h3 { margin: 0; font-size: 1.05rem; }
    .hint { margin: 0.15rem 0 0; font-size: 0.85rem; color: var(--p-text-muted-color); }

    ul.rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    .row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--p-border-radius, 6px);
      background: var(--p-content-background);
    }
    .row .body { flex: 1; min-width: 0; }
    .row a.title { color: inherit; text-decoration: none; font-size: 0.95rem; overflow-wrap: anywhere; }
    .row a.title:hover { text-decoration: underline; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.2rem; font-size: 0.78rem; color: var(--p-text-muted-color); }
    .dot { display: inline-block; width: 0.6rem; height: 0.6rem; border-radius: 50%; margin-right: 0.3rem; background: var(--p-text-muted-color); }
    .actions { display: flex; flex-shrink: 0; }
    .more { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color); }
    .empty { margin: 0; padding: 1.5rem 1rem; text-align: center; color: var(--p-text-muted-color); border: 1px dashed var(--p-content-border-color); border-radius: var(--p-border-radius, 6px); }

    .nav { display: flex; justify-content: space-between; gap: 0.5rem; }
  `],
  template: `
    <div class="page">
      <div>
        <h2>Revisión semanal</h2>
        <p class="last">{{ lastCompleted() }}</p>
      </div>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.view() && store.loading()) {
        <p-skeleton height="3rem" />
        <p-skeleton height="3rem" />
      } @else if (store.view(); as view) {
        <ol class="steps" aria-label="Pasos">
          @for (key of steps; track key; let i = $index) {
            <li [class.current]="i === store.step()" [attr.aria-current]="i === store.step() ? 'step' : null">
              {{ i + 1 }}. {{ titles[key] }} ({{ countOf(key) }})
            </li>
          }
        </ol>

        <section aria-labelledby="review-step">
          <h3 id="review-step">{{ titles[current()] }} ({{ countOf(current()) }})</h3>
          <p class="hint">{{ hints[current()] }}</p>
        </section>

        @switch (current()) {
          @case ('inbox') {
            <app-inbox-list />
            @if (inbox.total() > inbox.items().length) {
              <p class="more">… y {{ inbox.total() - inbox.items().length }} más en la <a routerLink="/app/bandeja">Bandeja</a></p>
            }
          }
          @case ('overdue') {
            @if (view.overdue.total) {
              <ul class="rows">
                @for (task of view.overdue.items; track task.id) {
                  <li class="row">
                    <div class="body">
                      <a class="title" [routerLink]="['/app/tareas', task.id]">{{ task.title }}</a>
                      <div class="meta">
                        <span><span class="dot" [style.background]="color(task)"></span>{{ task.areaName }}</span>
                        @if (task.dueDate) { <span>Vencía el {{ due(task.dueDate) }}</span> }
                      </div>
                    </div>
                    <div class="actions">
                      <p-button icon="pi pi-arrow-right" size="small" severity="secondary" [text]="true" [rounded]="true"
                        ariaLabel="Para mañana" title="Para mañana" [disabled]="store.busy().has(task.id)" (onClick)="store.postpone(task.id)" />
                      <p-button icon="pi pi-check" size="small" severity="success" [text]="true" [rounded]="true"
                        ariaLabel="Completar" title="Completar" [disabled]="store.busy().has(task.id)" (onClick)="store.complete(task.id)" />
                    </div>
                  </li>
                }
              </ul>
              @if (more(view.overdue)) { <p class="more">… y {{ more(view.overdue) }} más</p> }
            } @else {
              <p class="empty">No tienes tareas vencidas.</p>
            }
          }
          @case ('upcoming') {
            @if (view.upcoming.total) {
              <ul class="rows">
                @for (task of view.upcoming.items; track task.id) {
                  <li class="row">
                    <div class="body">
                      <a class="title" [routerLink]="['/app/tareas', task.id]">{{ task.title }}</a>
                      <div class="meta">
                        <span><span class="dot" [style.background]="color(task)"></span>{{ task.areaName }}</span>
                        @if (task.dueDate) { <span>Vence el {{ due(task.dueDate) }}</span> }
                      </div>
                    </div>
                    <div class="actions">
                      <p-button icon="pi pi-arrow-right" size="small" severity="secondary" [text]="true" [rounded]="true"
                        ariaLabel="Para mañana" title="Para mañana" [disabled]="store.busy().has(task.id)" (onClick)="store.postpone(task.id)" />
                      <p-button icon="pi pi-check" size="small" severity="success" [text]="true" [rounded]="true"
                        ariaLabel="Completar" title="Completar" [disabled]="store.busy().has(task.id)" (onClick)="store.complete(task.id)" />
                    </div>
                  </li>
                }
              </ul>
              @if (more(view.upcoming)) { <p class="more">… y {{ more(view.upcoming) }} más</p> }
            } @else {
              <p class="empty">Nada vence en los próximos 7 días.</p>
            }
          }
          @case ('notes') {
            @if (view.notes.total) {
              <ul class="rows">
                @for (note of view.notes.items; track note.id) {
                  <li class="row">
                    <div class="body">
                      <a class="title" [routerLink]="['/app/notes', note.id]">{{ noteLabel(note) }}</a>
                      @if (note.statusChangedAt) {
                        <div class="meta"><span>Así desde el {{ since(note.statusChangedAt) }}</span></div>
                      }
                    </div>
                    <p-select
                      [options]="statusOptions"
                      optionLabel="label"
                      optionValue="value"
                      size="small"
                      appendTo="body"
                      [ngModel]="note.status"
                      [disabled]="store.busy().has(note.id)"
                      (ngModelChange)="store.setNoteStatus(note.id, $event || null)"
                      ariaLabel="Estado de la nota"
                    />
                  </li>
                }
              </ul>
              @if (more(view.notes)) { <p class="more">… y {{ more(view.notes) }} más</p> }
            } @else {
              <p class="empty">No tienes notas en curso ni en pausa.</p>
            }
          }
        }

        <div class="nav">
          <p-button label="Anterior" icon="pi pi-arrow-left" size="small" severity="secondary" [outlined]="true"
            [disabled]="store.step() === 0" (onClick)="store.previous()" />
          @if (store.step() < steps.length - 1) {
            <p-button label="Siguiente" icon="pi pi-arrow-right" iconPos="right" size="small" (onClick)="store.next()" />
          } @else {
            <p-button label="Revisión completada" icon="pi pi-check" size="small" severity="success" (onClick)="finish()" />
          }
        </div>
      }
    </div>
  `,
})
export class ReviewPage implements OnInit {
  protected readonly store = inject(ReviewStore);
  protected readonly inbox = inject(InboxStore);
  private readonly router = inject(Router);

  protected readonly steps = REVIEW_STEPS;
  protected readonly titles = STEP_TITLES;
  protected readonly hints = STEP_HINTS;
  protected readonly statusOptions = [
    { label: 'Sin estado', value: '' },
    ...NOTE_STATUSES.map((status) => ({ label: NOTE_STATUS_LABELS[status], value: status as NoteStatus | '' })),
  ];

  protected readonly current = computed<ReviewStepKey>(() => REVIEW_STEPS[this.store.step()]);

  protected readonly lastCompleted = computed(() => {
    const at = this.store.view()?.lastCompletedAt;
    return at ? `Última revisión: ${formatDateTime(at)}` : 'Todavía no has completado ninguna revisión.';
  });

  async ngOnInit(): Promise<void> {
    this.store.reset();
    await this.store.load();
  }

  /** El paso de bandeja cuenta lo que queda tras procesar, sin esperar a recargar. */
  protected countOf(key: ReviewStepKey): number {
    const view = this.store.view();
    if (!view) return 0;
    return key === 'inbox' ? this.inbox.total() : view[key].total;
  }

  protected more(step: ReviewStep<unknown>): number {
    return step.total - step.items.length;
  }

  protected async finish(): Promise<void> {
    if (await this.store.finish()) {
      await this.router.navigate(['/app/hoy']);
    }
  }

  protected color(task: TaskSummary): string | null {
    return areaHex(task.areaColor);
  }

  protected due(day: string): string {
    return formatDueDate(day);
  }

  protected since(utc: string): string {
    return formatDateTime(utc);
  }

  protected noteLabel(note: ReviewNote): string {
    return note.title?.trim() || note.excerpt.trim() || 'Nota sin título';
  }
}
