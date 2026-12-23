import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TodayMoney, formatDueDate } from '../../../core/models';

const EUROS = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

/**
 * La sección «Dinero» de «Hoy» (specs/vista-hoy): los avisos de Kash, primero lo que puede salir
 * mal. Solo pinta lo que recibe; quien la usa decide si hay algo que enseñar (`hasMoney`).
 */
@Component({
  selector: 'app-today-money',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  styles: [`
    :host { display: block; }
    h2 { margin: 0 0 0.4rem; font-size: var(--synap-text-lg); font-weight: 700; letter-spacing: -0.015em; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; gap: 0.7rem; padding: 0.45rem 0; line-height: 1.4; }
    li i { flex: none; margin-top: 0.2rem; color: var(--p-text-muted-color); }
    li strong { display: block; font-weight: 600; overflow-wrap: anywhere; }
    li small { font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .risk i, .risk strong { color: var(--synap-overdue); }
    p { margin: 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .open { display: inline-block; margin-top: 0.4rem; padding: 0.35rem 0; font-size: var(--synap-text-sm); }
  `],
  template: `
    <section aria-labelledby="today-money">
      <h2 id="today-money">Dinero</h2>
      @switch (money().status) {
        @case ('unavailable') { <p>No se ha podido consultar Kash.</p> }
        @case ('needs_reconnect') {
          <p>Kash ya no acepta la conexión. <a routerLink="/app/settings" fragment="kash">Reconéctalo en Configuración</a>.</p>
        }
        @case ('ok') {
          <ul>
            @for (account of money().notices?.accounts; track $index) {
              <li class="risk">
                <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
                <span><strong>{{ account.name }} quedará en negativo</strong><small>El {{ day(account.firstNegativeOn) }}, hasta {{ euros(account.lowestBalance) }}</small></span>
              </li>
            }
            @for (charge of money().notices?.charges; track $index) {
              <li>
                <i class="pi pi-calendar" aria-hidden="true"></i>
                <span><strong>{{ charge.concept }}: {{ euros(charge.amount) }}</strong><small>Se cobra {{ charge.isToday ? 'hoy' : 'mañana' }}</small></span>
              </li>
            }
            @for (budget of money().notices?.budgets; track $index) {
              <li>
                <i class="pi pi-chart-pie" aria-hidden="true"></i>
                <span><strong>{{ budget.category }}: presupuesto superado</strong><small>{{ euros(budget.spent) }} de {{ euros(budget.limit) }} este mes</small></span>
              </li>
            }
            @for (increase of money().notices?.priceIncreases; track $index) {
              <li>
                <i class="pi pi-arrow-up" aria-hidden="true"></i>
                <span><strong>{{ increase.concept }} ha subido</strong><small>De {{ euros(increase.previousAmount) }} a {{ euros(increase.newAmount) }}</small></span>
              </li>
            }
          </ul>
          @if (money().webUrl; as url) {
            <a class="open" [href]="url" target="_blank" rel="noopener noreferrer">Abrir Kash</a>
          }
        }
      }
    </section>
  `,
})
export class TodayMoneyComponent {
  readonly money = input.required<TodayMoney>();

  protected readonly day = formatDueDate;

  protected euros(amount: number): string {
    return EUROS.format(amount);
  }
}
