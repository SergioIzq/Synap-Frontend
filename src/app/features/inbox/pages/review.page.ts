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
  areaTone,
  formatDueDate,
} from '../../../core/models';
import { formatDateTime } from '../../../core/utils/dates';
import { InboxListComponent } from '../components/inbox-list.component';
import { ReviewMoneyComponent } from '../components/review-money.component';
import { InboxStore } from '../store/inbox.store';
import { ReviewStepKey, ReviewStore } from '../store/review.store';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';

const STEP_TITLES: Record<ReviewStepKey, string> = {
  inbox: 'Vacía la bandeja',
  overdue: 'Tareas vencidas',
  upcoming: 'Próximos 7 días',
  notes: 'Notas en curso o en pausa',
  money: 'Dinero',
};

const STEP_HINTS: Record<ReviewStepKey, string> = {
  inbox: 'Decide qué hacer con lo que capturaste desde fuera.',
  overdue: 'Complétalas o pásalas a mañana.',
  upcoming: 'Lo que vence esta semana, por si hay que adelantar algo.',
  notes: '¿Siguen en marcha? Ajusta su estado.',
  money: 'Qué ha cambiado esta semana y qué viene. El detalle está en Kash.',
};

/**
 * La página «Revisión semanal» (specs/revision-semanal «[FRONT] Página Revisión semanal»): los
 * pasos uno a uno (el quinto, «Dinero», solo con Kash conectado), con avance y retroceso, y «Revisión completada» al final, que la
 * registra y lleva a «Hoy».
 */
@Component({
  selector: 'app-review-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, ButtonModule, FormsModule, InboxListComponent, MessageModule, ReviewMoneyComponent, RouterLink, SelectModule, SkeletonModule],
  styles: [`
    .page { display: flex; flex-direction: column; gap: 1rem; }

    .steps { display: flex; gap: 0.4rem; list-style: none; margin: 0; padding: 0; flex-wrap: wrap; }
    .steps li {
      font-size: var(--synap-text-xs);
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      border: 1px solid var(--p-content-border-color);
      color: var(--p-text-muted-color);
    }
    .steps li.current { border-color: var(--p-primary-color); color: var(--p-primary-color); font-weight: 600; }

    section h2 { margin: 0; font-size: var(--synap-text-lg); }
    .hint { margin: 0.15rem 0 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }

    ul.rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    .row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);
    }
    .row .body { flex: 1; min-width: 0; }
    .row a.title { color: inherit; text-decoration: none; font-size: var(--synap-text-sm); overflow-wrap: anywhere; }
    .row a.title:hover { text-decoration: underline; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.2rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .dot { display: inline-block; width: 0.6rem; height: 0.6rem; border-radius: 50%; margin-right: 0.3rem; background: var(--p-text-muted-color); }
    .actions { display: flex; flex-shrink: 0; }
    .more { margin: 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .empty { margin: 0; padding: 1.5rem 1rem; text-align: center; color: var(--p-text-muted-color); border: 1px dashed var(--p-content-border-color); border-radius: var(--synap-radius-control); }

    .nav { display: flex; justify-content: space-between; gap: 0.5rem; }
  `],
  template: `
    <div class="page">
      <app-page-header heading="Revisión semanal" [intro]="lastCompleted()" />

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.view() && store.loading()) {
        <p-skeleton height="3rem" />
        <p-skeleton height="3rem" />
      } @else if (store.view(); as view) {
        <ol class="steps" aria-label="Pasos">
          @for (key of store.steps(); track key; let i = $index) {
            <li [class.current]="i === store.step()" [attr.aria-current]="i === store.step() ? 'step' : null">
              {{ i + 1 }}. {{ label(key) }}
            </li>
          }
        </ol>

        <section aria-labelledby="review-step">
          <h2 id="review-step">{{ label(current()) }}</h2>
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
                      <p-button icon="pi pi-check" size="small" [text]="true" [rounded]="true"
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
                      <p-button icon="pi pi-check" size="small" [text]="true" [rounded]="true"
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
          @case ('money') {
            @if (store.money(); as money) {
              <app-review-money [money]="money" [loading]="store.moneyLoading()" (retry)="store.loadMoney()" />
            }
          }
        }

        <div class="nav">
          <p-button label="Anterior" icon="pi pi-arrow-left" size="small" severity="secondary" [outlined]="true"
            [disabled]="store.step() === 0" (onClick)="store.previous()" />
          @if (store.step() < store.steps().length - 1) {
            <p-button label="Siguiente" icon="pi pi-arrow-right" iconPos="right" size="small" (onClick)="store.next()" />
          } @else {
            <p-button label="Revisión completada" icon="pi pi-check" size="small" (onClick)="finish()" />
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

  protected readonly hints = STEP_HINTS;
  protected readonly statusOptions = [
    { label: 'Sin estado', value: '' },
    ...NOTE_STATUSES.map((status) => ({ label: NOTE_STATUS_LABELS[status], value: status as NoteStatus | '' })),
  ];

  protected readonly current = computed<ReviewStepKey>(() => this.store.steps()[this.store.step()]);

  protected readonly lastCompleted = computed(() => {
    const at = this.store.view()?.lastCompletedAt;
    return at ? `Última revisión: ${formatDateTime(at)}` : 'Todavía no has completado ninguna revisión.';
  });

  async ngOnInit(): Promise<void> {
    this.store.reset();
    // A la vez y sin esperarla: Kash puede tardar.
    void this.store.loadMoney();
    await this.store.load();
  }

  /** El paso de bandeja cuenta lo que queda tras procesar, sin esperar a recargar. */
  private countOf(key: ReviewStepKey): number | undefined {
    if (key === 'inbox') return this.inbox.total();
    // Sin datos de Kash no hay número: un 0 diría que no hay nada por revisar.
    return key === 'money' ? this.store.money()?.week?.points : (this.store.view()?.[key].total ?? 0);
  }

  protected label(key: ReviewStepKey): string {
    const count = this.countOf(key);
    return count === undefined ? STEP_TITLES[key] : `${STEP_TITLES[key]} (${count})`;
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
    return areaTone(task.areaColor);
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
