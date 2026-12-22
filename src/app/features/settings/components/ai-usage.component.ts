import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { SettingsService } from '../../../core/services/api/settings.service';
import { AiModelUsage, AiUsage } from '../../../core/models';
import { parseApiDate } from '../../../core/utils/dates';

/**
 * Lo que el asistente ha gastado hoy y lo que queda según Groq (specs/user-settings «Consumo del
 * asistente en Configuración»). Se carga aparte de los ajustes: si falla, solo falla esta sección.
 */
@Component({
  selector: 'app-ai-usage',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, SkeletonModule],
  styles: [`
    section { margin-top: 1.25rem; }
    h3 { margin: 0 0 0.4rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    p { margin: 0; line-height: 1.45; }
    ul { margin: 0.4rem 0 0; padding: 0; list-style: none; }
    li { font-size: var(--synap-text-sm); line-height: 1.5; overflow-wrap: anywhere; }
    li + li { margin-top: 0.4rem; }
    .total { font-size: var(--synap-text-sm); font-weight: 600; font-variant-numeric: tabular-nums; }
    .muted { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .note { margin-top: 0.5rem; }
    .failed { font-size: var(--synap-text-sm); display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
  `],
  template: `
    <section aria-labelledby="ai-usage-title">
      <h3 id="ai-usage-title">Consumo de hoy</h3>
      @if (usage(); as usage) {
        <p class="total">{{ requests(usage.requests) }} · {{ number(usage.inputTokens + usage.outputTokens) }} tokens</p>
        @if (usage.cachedTokens > 0) {
          <p class="muted">{{ number(usage.cachedTokens) }} de esos tokens, en caché de Groq</p>
        }
        @if (details().length > 0) {
          <ul>
            @for (model of details(); track model.model) {
              <li>
                {{ model.model }}
                @if (usage.models.length > 1) {
                  <span class="muted">· {{ requests(model.requests) }}</span>
                }
                @if (model.limit; as limit) {
                  <p class="muted">
                    Quedan {{ number(limit.remaining) }} de {{ requests(limit.total) }} al día, según Groq
                  </p>
                }
              </li>
            }
          </ul>
        }
        <p class="muted note">
          Solo cuenta el asistente. Groq suma también otros usos de tu key, como la captura por Telegram.
        </p>
      } @else if (failed()) {
        <div class="failed" role="alert">
          <p>No se ha podido cargar el consumo.</p>
          <p-button label="Reintentar" size="small" severity="secondary" [text]="true" (onClick)="load()" />
        </div>
      } @else {
        <p-skeleton height="2.5rem" borderRadius="8px" />
      }
    </section>
  `,
})
export class AiUsageComponent {
  private readonly settingsService = inject(SettingsService);

  /** Cuándo se guardó la clave: al cambiarla, los límites vistos son de otra cuenta de Groq. */
  readonly keyUpdatedAt = input<string | null>(null);

  protected readonly usage = signal<AiUsage | null>(null);
  protected readonly failed = signal(false);

  /** Con un solo modelo y sin límite conocido, el total ya lo dice todo. */
  protected readonly details = computed<AiModelUsage[]>(() => {
    const models = this.usage()?.models ?? [];
    return models.length > 1 ? models : models.filter((m) => m.limit);
  });

  private request = 0;

  constructor() {
    effect(() => {
      this.keyUpdatedAt();
      untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    const request = ++this.request;
    this.usage.set(null);
    this.failed.set(false);
    try {
      const usage = await firstValueFrom(this.settingsService.aiUsage());
      if (request === this.request) this.usage.set(withoutExpiredLimits(usage));
    } catch {
      if (request === this.request) this.failed.set(true);
    }
  }

  protected number(value: number): string {
    // Sin forzarlo, el español no separa los miles de cuatro cifras y bailan con los de cinco.
    return value.toLocaleString('es-ES', { useGrouping: true });
  }

  protected requests(count: number): string {
    return `${this.number(count)} ${count === 1 ? 'petición' : 'peticiones'}`;
  }
}

function withoutExpiredLimits(usage: AiUsage): AiUsage {
  const now = Date.now();
  return {
    ...usage,
    models: usage.models.map((m) => (m.limit && parseApiDate(m.limit.resetsAt).getTime() <= now ? { ...m, limit: null } : m)),
  };
}
