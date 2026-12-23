import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ReviewMoney, formatDueDate } from '../../../core/models';
import { compareEuros, formatEuros } from '../../../core/utils/money';

/**
 * El paso «Dinero» de la revisión (specs/revision-semanal «Paso Dinero de la revisión»): primero lo
 * que pide mirarlo, luego las comparaciones y los próximos cargos. Solo lee; el detalle está en Kash.
 */
@Component({
  selector: 'app-review-money',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, RouterLink],
  styles: [`
    :host { display: flex; flex-direction: column; gap: 1rem; }
    h3 { margin: 0 0 0.3rem; font-size: var(--synap-text-md, 1rem); font-weight: 600; }
    p { margin: 0; font-size: var(--synap-text-sm); }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; gap: 0.7rem; padding: 0.4rem 0; line-height: 1.4; font-size: var(--synap-text-sm); }
    li i { flex: none; margin-top: 0.2rem; color: var(--p-text-muted-color); }
    li strong { display: block; font-weight: 600; overflow-wrap: anywhere; }
    li small, .muted { font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .risk i, .risk strong { color: var(--synap-overdue); }
    .open { align-self: flex-start; padding: 0.35rem 0; font-size: var(--synap-text-sm); }
    .failed { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
  `],
  template: `
    @switch (money().status) {
      @case ('unavailable') {
        <div class="failed" role="status">
          <p>No se ha podido consultar Kash. Puedes reintentarlo o completar la revisión sin este paso.</p>
          <p-button label="Reintentar" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="loading()" (onClick)="retry.emit()" />
        </div>
      }
      @case ('needs_reconnect') {
        <p>Kash ya no acepta la conexión. <a routerLink="/app/settings" fragment="kash">Reconéctalo en Configuración</a>.</p>
      }
      @case ('ok') {
        @if (money().week; as week) {
          <section aria-labelledby="review-money-points">
            <h3 id="review-money-points">Por revisar</h3>
            @if (week.points) {
              <ul>
                @for (account of week.accounts; track $index) {
                  <li class="risk">
                    <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
                    <span><strong>{{ account.name }} quedará en negativo</strong><small>El {{ day(account.firstNegativeOn) }}, hasta {{ euros(account.lowestBalance) }}</small></span>
                  </li>
                }
                @for (budget of week.budgets; track $index) {
                  <li>
                    <i class="pi pi-chart-pie" aria-hidden="true"></i>
                    <span><strong>{{ budget.category }}: presupuesto superado</strong><small>{{ euros(budget.spent) }} de {{ euros(budget.limit) }} este mes</small></span>
                  </li>
                }
                @for (rising of week.risingCategories; track $index) {
                  <li>
                    <i class="pi pi-chart-line" aria-hidden="true"></i>
                    <span><strong>{{ rising.category }}: gastas más de lo habitual</strong><small>{{ euros(rising.spent) }} este mes; a estas alturas sueles llevar {{ euros(rising.usual) }}</small></span>
                  </li>
                }
                @for (increase of week.priceIncreases; track $index) {
                  <li>
                    <i class="pi pi-arrow-up" aria-hidden="true"></i>
                    <span><strong>{{ increase.concept }} ha subido</strong><small>De {{ euros(increase.previousAmount) }} a {{ euros(increase.newAmount) }}</small></span>
                  </li>
                }
              </ul>
            } @else {
              <p class="muted">No hay nada por revisar.</p>
            }
          </section>

          <section aria-labelledby="review-money-week">
            <h3 id="review-money-week">Últimos 7 días: {{ euros(week.lastDays) }}</h3>
            <p class="muted">Los 7 anteriores: {{ euros(week.previousDays) }}. Has gastado {{ compare(week.lastDays, week.previousDays) }}.</p>
            @if (week.changes.length) {
              <ul aria-label="Categorías que más han cambiado">
                @for (change of week.changes; track change.category) {
                  <li><span><strong>{{ change.category }}</strong><small>{{ euros(change.current) }}, {{ compare(change.current, change.previous) }}</small></span></li>
                }
              </ul>
            }
          </section>

          <section aria-labelledby="review-money-month">
            <h3 id="review-money-month">Este mes: {{ euros(week.monthSpent) }}</h3>
            <p class="muted">
              @if (week.monthUsual > 0) {
                A estas alturas sueles llevar {{ euros(week.monthUsual) }}. Has gastado {{ compare(week.monthSpent, week.monthUsual) }}.
              } @else {
                Aún no hay meses anteriores con los que comparar.
              }
            </p>
          </section>

          <section aria-labelledby="review-money-charges">
            <h3 id="review-money-charges">Próximos cargos</h3>
            @if (week.charges.length) {
              <ul>
                @for (charge of week.charges; track $index) {
                  <li>
                    <i class="pi pi-calendar" aria-hidden="true"></i>
                    <span><strong>{{ charge.concept }}: {{ euros(charge.amount) }}</strong><small>El {{ day(charge.day) }}</small></span>
                  </li>
                }
              </ul>
            } @else {
              <p class="muted">No hay cargos programados en los próximos 7 días.</p>
            }
          </section>
        }
        @if (money().webUrl; as url) {
          <a class="open" [href]="url" target="_blank" rel="noopener noreferrer">Abrir Kash</a>
        }
      }
    }
  `,
})
export class ReviewMoneyComponent {
  readonly money = input.required<ReviewMoney>();
  readonly loading = input(false);
  readonly retry = output<void>();

  protected readonly day = formatDueDate;
  protected readonly euros = formatEuros;
  protected readonly compare = compareEuros;
}
