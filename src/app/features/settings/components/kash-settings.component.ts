import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, linkedSignal, signal, WritableSignal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { formatDateTime } from '../../../core/utils/dates';
import { NotificationService } from '../../../core/services/notification.service';
import { SettingsStore } from '../store/settings.store';

/**
 * Configuración > Kash (specs/conexion-kash «Ajustes de Kash en Configuración»). El token solo viaja
 * al conectar: la API devuelve sus cuatro últimos caracteres y nada más.
 */
@Component({
  selector: 'app-kash-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, ReactiveFormsModule, ButtonModule, MessageModule, PasswordModule, TagModule, ToggleSwitchModule],
  styles: [`
    .status { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
    .since { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .intro { margin: 0 0 0.75rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .field { display: flex; flex-direction: column; gap: 0.3rem; }
    .field label { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .row { display: flex; align-items: center; gap: 0.75rem; }
    .row.next { margin-top: 1rem; }
    .row label { font-size: var(--synap-text-sm); }
    .hint { margin: 0.4rem 0 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .buttons { display: flex; gap: 0.5rem; margin: 0.75rem 0; flex-wrap: wrap; }
  `],
  template: `
    @let connection = store.kash()?.connection;
    <div class="status">
      @if (!connection) {
        <p-tag severity="secondary" value="Sin conectar" />
      } @else {
        @if (connection.needsReconnect) {
          <p-tag severity="warn" value="Hay que reconectar" icon="pi pi-exclamation-triangle" />
        } @else {
          <p-tag severity="success" value="Conectado" icon="pi pi-check" />
        }
        <span class="since">Token …{{ connection.tokenLast4 }}, desde el {{ since(connection.connectedAt) }}</span>
      }
    </div>

    @if (!connection || connection.needsReconnect) {
      <p class="intro">
        @if (connection) {
          Kash ha dejado de aceptar el token guardado. Crea otro en Kash y pégalo aquí.
        } @else {
          Crea en Kash un token personal de <strong>solo lectura</strong> y pégalo aquí. Synap consulta tus avisos al
          momento y no guarda tus movimientos.
        }
      </p>
      <form [formGroup]="form" (ngSubmit)="connect()">
        <div class="field">
          <label for="kash-token">Token de Kash</label>
          <p-password inputId="kash-token" formControlName="token" [feedback]="false" [toggleMask]="true" [fluid]="true" autocomplete="off" />
        </div>
        <div class="buttons">
          <p-button type="submit" [label]="connection ? 'Reconectar' : 'Conectar'" icon="pi pi-link" size="small" [disabled]="form.invalid || store.saving()" />
        </div>
      </form>
    }

    @if (connection) {
      <div class="row">
        <p-toggleswitch inputId="kash-briefing" [(ngModel)]="inBriefing" [disabled]="store.saving()" (onChange)="setBriefing($event.checked)" />
        <label for="kash-briefing">Incluir los avisos en el briefing</label>
      </div>
      <p class="hint">Si lo activas, los importes se envían por Telegram con el resto del briefing.</p>
      <div class="row next">
        <p-toggleswitch inputId="kash-assistant" [(ngModel)]="inAssistant" [disabled]="store.saving()" (onChange)="setAssistant($event.checked)" />
        <label for="kash-assistant">Permitir que el asistente consulte mis finanzas</label>
      </div>
      <p class="hint">
        Si lo activas, los totales que consulte se envían a Groq para redactar la respuesta. Esa respuesta se guarda en este
        dispositivo y se vuelve a enviar con las siguientes preguntas de la conversación.
      </p>
      <div class="buttons">
        <p-button label="Desconectar" icon="pi pi-times" size="small" severity="danger" [text]="true" [disabled]="store.saving()" (onClick)="confirmDisconnect()" />
      </div>
    }

    @if (error(); as message) {
      <p-message severity="error" styleClass="w-full"><span>{{ message }}</span></p-message>
    }
  `,
})
export class KashSettingsComponent {
  protected readonly store = inject(SettingsStore);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  protected readonly error = signal<string | null>(null);
  protected readonly since = formatDateTime;
  protected readonly form = inject(FormBuilder).nonNullable.group({ token: ['', [Validators.required]] });

  // linkedSignal, como en el briefing: si no se guarda, el interruptor tiene que volver a su sitio.
  protected readonly inBriefing = linkedSignal(() => this.store.kash()?.connection?.inBriefing ?? false);
  protected readonly inAssistant = linkedSignal(() => this.store.kash()?.connection?.inAssistant ?? false);

  protected async connect(): Promise<void> {
    if (this.form.invalid) return;
    const { token } = this.form.getRawValue();
    if (await this.run(() => this.store.connectKash(token.trim()))) {
      // El token no se queda en la página más que la petición que lo usa.
      this.form.reset();
      this.notifications.success('Kash conectado');
    }
  }

  protected setBriefing(include: boolean): Promise<void> {
    return this.toggle(this.inBriefing, include, () => this.store.setKashBriefing(include));
  }

  protected setAssistant(allow: boolean): Promise<void> {
    return this.toggle(this.inAssistant, allow, () => this.store.setKashAssistant(allow));
  }

  private async toggle(setting: WritableSignal<boolean>, on: boolean, save: () => Promise<void>): Promise<void> {
    setting.set(on);
    this.changeDetector.detectChanges();
    if (!(await this.run(save))) {
      setting.set(!on);
    }
  }

  protected confirmDisconnect(): void {
    this.confirmationService.confirm({
      header: 'Desconectar Kash',
      message: 'Synap borrará el token y dejará de usar tu dinero en «Hoy», en el briefing y en el asistente. ¿Continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Desconectar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.disconnect(),
    });
  }

  private async disconnect(): Promise<void> {
    if (await this.run(() => this.store.disconnectKash())) {
      this.notifications.success('Kash desconectado');
    }
  }

  private async run(action: () => Promise<void>): Promise<boolean> {
    this.error.set(null);
    try {
      await action();
      return true;
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'No se pudo completar la acción.');
      return false;
    }
  }
}
