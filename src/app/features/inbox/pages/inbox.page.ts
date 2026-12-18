import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { InboxListComponent } from '../components/inbox-list.component';
import { InboxStore } from '../store/inbox.store';

/**
 * La página «Bandeja» (specs/bandeja «[FRONT] Página Bandeja»): lo capturado desde Telegram o el
 * Atajo que falta por procesar, lo más antiguo primero.
 */
@Component({
  selector: 'app-inbox-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InboxListComponent, MessageModule, RouterLink, SkeletonModule],
  styles: [`
    .page { padding: 1rem; display: flex; flex-direction: column; gap: 1rem; max-width: 52rem; }
    h2 { margin: 0; font-size: 1.35rem; }
    .intro { margin: 0.15rem 0 0; font-size: 0.9rem; color: var(--p-text-muted-color); }
    .more { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color); }
  `],
  template: `
    <div class="page">
      <div>
        <h2>Bandeja</h2>
        <p class="intro">
          Lo que capturaste desde Telegram o el Atajo. Decide qué hacer con cada cosa; la
          <a routerLink="/app/revision">revisión semanal</a> empieza por aquí.
        </p>
      </div>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.loaded() && store.loading()) {
        <p-skeleton height="3rem" />
        <p-skeleton height="3rem" />
      } @else if (store.loaded()) {
        <app-inbox-list />
        @if (store.total() > store.items().length) {
          <p class="more">… y {{ store.total() - store.items().length }} más: procesa estas para ver el resto.</p>
        }
      }
    </div>
  `,
})
export class InboxPage implements OnInit {
  protected readonly store = inject(InboxStore);

  constructor() {
    onPullToRefresh(() => this.store.load());
  }

  async ngOnInit(): Promise<void> {
    // Se pide al entrar: la bandeja de otra sesión en este dispositivo no vale.
    this.store.reset();
    await this.store.load();
  }
}
