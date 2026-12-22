import { ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { SettingsStore } from '../store/settings.store';

const DEFAULT_DAY = 0; // domingo
const DEFAULT_HOUR = 18;

/** De lunes a domingo; el valor es el de `Date.getDay()` (0 domingo). */
const DAYS = [
  { label: 'Lunes', value: 1 },
  { label: 'Martes', value: 2 },
  { label: 'Miércoles', value: 3 },
  { label: 'Jueves', value: 4 },
  { label: 'Viernes', value: 5 },
  { label: 'Sábado', value: 6 },
  { label: 'Domingo', value: 0 },
];

/**
 * Configuración > Revisión semanal: el aviso por Telegram, su día y su hora (specs/revision-semanal
 * «[FRONT] Ajuste del aviso en Configuración»). Mismo comportamiento que el del briefing: un
 * guardado que falla devuelve el control a lo guardado.
 */
@Component({
  selector: 'app-weekly-review-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, MessageModule, SelectModule, SkeletonModule, ToggleSwitchModule],
  styles: [`
    .intro { margin: 0 0 0.75rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .row + .row { margin-top: 0.9rem; }
    label { font-size: var(--synap-text-sm); }
    .warning { margin-top: 0.9rem; }
  `],
  template: `
    @if (store.loading()) {
      <p-skeleton height="2.5rem" />
    } @else {
      <p class="intro">Un aviso por Telegram con lo que tienes por revisar y el enlace para empezar. No llega si esa semana ya la hiciste.</p>

      <div class="row">
        <p-toggleswitch
          inputId="weekly-review-enabled"
          [(ngModel)]="enabled"
          [disabled]="store.saving()"
          (onChange)="toggle($event.checked)"
          ariaLabel="Recibir el aviso de la revisión semanal"
        />
        <label for="weekly-review-enabled">Avisarme cada semana</label>
      </div>

      @if (enabled()) {
        <div class="row">
          <label for="weekly-review-day">El</label>
          <p-select
            inputId="weekly-review-day"
            [options]="days"
            [(ngModel)]="day"
            [disabled]="store.saving()"
            (onChange)="change($event.value, hour())"
            optionLabel="label"
            optionValue="value"
            appendTo="body"
          />
          <label for="weekly-review-hour">a las</label>
          <p-select
            inputId="weekly-review-hour"
            [options]="hours"
            [(ngModel)]="hour"
            [disabled]="store.saving()"
            (onChange)="change(day(), $event.value)"
            optionLabel="label"
            optionValue="value"
            appendTo="body"
          />
          <span>hora local</span>
        </div>
      }

      @if (enabled() && !canBeDelivered()) {
        <p-message class="warning" severity="warn" size="small">
          Conecta Telegram: el aviso se envía por ahí y, hasta entonces, no te llegará.
        </p-message>
      }

      @if (error(); as message) {
        <p-message class="warning" severity="error" size="small">{{ message }}</p-message>
      }
    }
  `,
})
export class WeeklyReviewSettingsComponent {
  readonly store = inject(SettingsStore);
  private readonly changeDetector = inject(ChangeDetectorRef);

  protected readonly error = signal<string | null>(null);

  protected readonly enabled = linkedSignal(() => this.store.weeklyReview()?.enabled ?? false);
  protected readonly day = linkedSignal(() => this.store.weeklyReview()?.day ?? DEFAULT_DAY);
  protected readonly hour = linkedSignal(() => this.store.weeklyReview()?.hour ?? DEFAULT_HOUR);
  protected readonly canBeDelivered = computed(() => this.store.weeklyReview()?.canBeDelivered ?? false);

  protected readonly days = DAYS;
  protected readonly hours = Array.from({ length: 24 }, (_, h) => ({
    label: `${h.toString().padStart(2, '0')}:00`,
    value: h,
  }));

  // El valor llega en el evento: PrimeNG emite onChange antes de que ngModel lo escriba.
  protected async toggle(enabled: boolean): Promise<void> {
    this.settle(() => this.enabled.set(enabled));
    if (!(await this.save(enabled, this.day(), this.hour()))) {
      this.enabled.set(this.store.weeklyReview()?.enabled ?? false);
    }
  }

  protected async change(day: number, hour: number): Promise<void> {
    this.settle(() => {
      this.day.set(day);
      this.hour.set(hour);
    });
    if (!(await this.save(true, day, hour))) {
      this.day.set(this.store.weeklyReview()?.day ?? DEFAULT_DAY);
      this.hour.set(this.store.weeklyReview()?.hour ?? DEFAULT_HOUR);
    }
  }

  /** Como en el briefing: el control muestra el valor nuevo antes del guardado que puede deshacerlo. */
  private settle(apply: () => void): void {
    apply();
    this.changeDetector.detectChanges();
  }

  private async save(enabled: boolean, day: number, hour: number): Promise<boolean> {
    this.error.set(null);
    try {
      await this.store.setWeeklyReview(enabled, day, hour);
      return true;
    } catch (err) {
      this.error.set(err instanceof Error && err.message ? err.message : 'No se pudo guardar el aviso semanal.');
      return false;
    }
  }
}
