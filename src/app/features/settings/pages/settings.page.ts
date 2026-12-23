import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { AuthService } from '../../../core/services/api/auth.service';
import { ApiTokenStatus } from '../../../core/models';
import { ThemePreference, ThemeService } from '../../../core/services/theme.service';
import { CompletionSoundService } from '../../../core/services/completion-sound.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SettingsStore } from '../store/settings.store';
import { formatDateTime } from '../../../core/utils/dates';
import { AiUsageComponent } from '../components/ai-usage.component';
import { AccountSettingsComponent } from '../components/account-settings.component';
import { MemorySettingsComponent } from '../components/memory-settings.component';
import { BriefingSettingsComponent } from '../components/briefing-settings.component';
import { WeeklyReviewSettingsComponent } from '../components/weekly-review-settings.component';
import { CalendarSettingsComponent } from '../components/calendar-settings.component';
import { KashSettingsComponent } from '../components/kash-settings.component';
import { TelegramSettingsComponent } from '../components/telegram-settings.component';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';

const GROQ_KEYS_URL = 'https://console.groq.com/keys';
const IOS_SHORTCUT_DOCS_URL = 'https://github.com/SergioIzq/Synap-Workspace/blob/main/docs/ios-shortcut-setup.md';

interface ModelOption {
  label: string;
  value: string | null;
  /** Unknown (undefined) when the model isn't in the list Groq returned. */
  supportsActions?: boolean;
}

@Component({
  selector: 'app-settings-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    PageHeaderComponent,
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    CardModule,
    MessageModule,
    PasswordModule,
    SelectModule,
    SkeletonModule,
    TagModule,
    InputTextModule,
    SelectButtonModule,
    ToggleSwitchModule,
    AccountSettingsComponent,
    AiUsageComponent,
    MemorySettingsComponent,
    CalendarSettingsComponent,
    KashSettingsComponent,
    TelegramSettingsComponent,
    BriefingSettingsComponent,
    WeeklyReviewSettingsComponent,
  ],
  styles: [`
    /*
     * specs/web-experience «Configuración usa el ancho disponible» (aprovechar-ancho-escritorio D3):
     * las columnas dependen del ancho del contenido, no de la ventana, y las tarjetas se reparten en
     * columnas CSS para que alturas muy distintas no dejen huecos.
     */
    :host { display: block; container-type: inline-size; }


    app-page-header { margin-bottom: 1.75rem; }

    .sections { columns: 1; column-gap: 1.25rem; }
    .sections > p-card { display: block; break-inside: avoid; margin-bottom: 1.25rem; }

    @container (min-width: 720px) { .sections { columns: 2; } }
    @container (min-width: 1200px) { .sections { columns: 3; } }

    .section-header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.25rem;

      h2 { margin: 0; font-size: var(--synap-text-md); font-weight: 650; flex: 1; }
      i { color: var(--p-primary-color); font-size: var(--synap-text-lg); }
    }

    .sound-toggle { display: flex; align-items: center; gap: 0.75rem; margin-top: 1rem; }
    .section-description {
      margin: 0 0 1.25rem;
      color: var(--p-text-muted-color);
      font-size: var(--synap-text-sm);
      line-height: 1.55;

      a { color: var(--p-primary-color); }
    }

    .field { display: flex; flex-direction: column; gap: 0.4rem; margin-bottom: 1rem; }

    .field-label { font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }

    .key-status {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.75rem 1rem;
      margin-bottom: 1rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-control);
      background: var(--synap-page-bg);

      code { font-size: var(--synap-text-sm); }
      .muted { color: var(--p-text-muted-color); font-size: var(--synap-text-xs); }
      .spacer { flex: 1; }
    }

    .key-form {
      display: flex;
      gap: 0.5rem;
      align-items: flex-start;
      flex-wrap: wrap;

      .key-input { flex: 1; min-width: 220px; }
    }

    .privacy-note {
      display: flex;
      gap: 0.5rem;
      margin: 0.75rem 0 0;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);

      i { margin-top: 0.1rem; }
    }

    .token-reveal {
      display: flex;
      gap: 0.5rem;
      margin: 1rem 0 0.5rem;

      input { flex: 1; font-family: var(--synap-font-mono); font-size: var(--synap-text-sm); }
    }


    .inline-error { margin-top: 0.5rem; }

    .model-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      width: 100%;
      min-width: 0;

      span { overflow: hidden; text-overflow: ellipsis; }
      ::ng-deep .p-tag { flex-shrink: 0; font-size: var(--synap-text-xs); }
    }

    .model-hint { margin: 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); line-height: 1.45; }
  `],
  template: `
    <app-page-header heading="Configuración" intro="Tu asistente, tus accesos y tu cuenta." />

    @if (settingsStore.error()) {
      <p-message severity="error" styleClass="w-full" style="margin-bottom: 1rem">{{ settingsStore.error() }}</p-message>
    }

    @if (!settingsStore.loaded() && settingsStore.loading()) {
      <p-skeleton height="220px" borderRadius="12px" styleClass="mb-3" />
      <p-skeleton height="160px" borderRadius="12px" styleClass="mb-3" />
    } @else if (settingsStore.settings(); as settings) {
      <div class="sections">
        <!-- ─── Asistente IA ─────────────────────────────────────────── -->
        <p-card id="ai">
          <div class="section-header">
            <i class="pi pi-sparkles"></i>
            <h2>Asistente IA</h2>
            @if (settings.ai.hasGroqKey) {
              <p-tag severity="success" value="Configurado" icon="pi pi-check" />
            } @else {
              <p-tag severity="warn" value="Sin configurar" icon="pi pi-exclamation-triangle" />
            }
          </div>
          <p class="section-description">
            El asistente usa <strong>tu propia API key de Groq</strong>, así que su uso corre por tu cuenta (Groq ofrece un
            plan gratuito). Consíguela en
            <a [href]="groqKeysUrl" target="_blank" rel="noopener">console.groq.com/keys</a> y pégala aquí.
          </p>

          @if (settings.ai.hasGroqKey && !editingKey()) {
            <div class="key-status">
              <i class="pi pi-key"></i>
              <code>{{ settings.ai.groqKeyMasked }}</code>
              @if (settings.ai.groqKeyUpdatedAt) {
                <span class="muted">Actualizada el {{ formatDate(settings.ai.groqKeyUpdatedAt) }}</span>
              }
              <span class="spacer"></span>
              <p-button label="Cambiar" icon="pi pi-pencil" size="small" severity="secondary" [outlined]="true" (onClick)="startEditingKey()" />
              <p-button
                label="Eliminar"
                icon="pi pi-trash"
                size="small"
                severity="danger"
                [text]="true"
                [loading]="settingsStore.saving() && pendingAction() === 'delete'"
                (onClick)="confirmDeleteKey()"
              />
            </div>
          } @else {
            <form class="key-form" [formGroup]="keyForm" (ngSubmit)="saveKey()">
              <div class="key-input">
                <p-password
                  formControlName="apiKey"
                  [feedback]="false"
                  [toggleMask]="true"
                  placeholder="gsk_…"
                  autocomplete="off"
                  inputStyleClass="w-full"
                  styleClass="w-full"
                  [fluid]="true"
                />
              </div>
              <p-button
                type="submit"
                label="Guardar"
                icon="pi pi-check"
                [disabled]="keyForm.invalid"
                [loading]="settingsStore.saving() && pendingAction() === 'save'"
              />
              @if (settings.ai.hasGroqKey) {
                <p-button type="button" label="Cancelar" severity="secondary" [text]="true" (onClick)="cancelEditingKey()" />
              }
            </form>
            @if (keyError()) {
              <p-message severity="error" size="small" styleClass="inline-error">{{ keyError() }}</p-message>
            }
          }

          <p class="privacy-note">
            <i class="pi pi-lock"></i>
            <span>Se valida con Groq antes de guardarse, se almacena cifrada y nunca se vuelve a mostrar completa.</span>
          </p>

          @if (settings.ai.hasGroqKey) {
            <div class="field" style="margin: 1.25rem 0 0">
              <label class="field-label" for="model-select">Modelo</label>
              <p-select
                inputId="model-select"
                [options]="modelOptions()"
                [ngModel]="settings.ai.groqModel"
                (ngModelChange)="changeModel($event)"
                optionLabel="label"
                optionValue="value"
                [loading]="settingsStore.modelsLoading()"
                [disabled]="settingsStore.saving()"
                [filter]="modelOptions().length > 8"
                filterBy="label"
                placeholder="Selecciona un modelo"
                styleClass="w-full"
              >
                <ng-template #item let-option>
                  <div class="model-option">
                    <span>{{ option.label }}</span>
                    @if (option.supportsActions) {
                      <p-tag value="Acciones" severity="info" icon="pi pi-bolt" />
                    }
                  </div>
                </ng-template>
              </p-select>
              @if (settingsStore.modelsError()) {
                <p-message severity="warn" size="small">{{ settingsStore.modelsError() }}</p-message>
              } @else if (selectedModelUnavailable()) {
                <p-message severity="warn" size="small">
                  El modelo guardado ya no está disponible para tu key. Elige otro o vuelve al modelo por defecto.
                </p-message>
              } @else if (selectedModelLacksActions()) {
                <p class="model-hint">
                  <i class="pi pi-info-circle"></i>
                  Con este modelo el asistente solo responde preguntas: no puede crear notas, añadir etiquetas ni
                  recordar cosas. Para eso, elige un modelo con la etiqueta «Acciones».
                </p>
              }
            </div>
            <app-ai-usage [keyUpdatedAt]="settings.ai.groqKeyUpdatedAt" />
          }
        </p-card>

        <!-- ─── Memoria ─────────────────────────────────────────────── -->
        <p-card id="memoria">
          <div class="section-header">
            <i class="pi pi-lightbulb"></i>
            <h2>Memoria</h2>
          </div>
          <p class="section-description">
            Lo que el asistente sabe de ti y tiene en cuenta en todas sus respuestas: preferencias, contexto, objetivos.
            También puedes pedirle en el chat que recuerde algo.
          </p>
          <app-memory-settings />
        </p-card>

        <!-- ─── Briefing diario ──────────────────────────────────────── -->
        <p-card id="briefing">
          <div class="section-header">
            <i class="pi pi-sun"></i>
            <h2>Briefing diario</h2>
          </div>
          <p class="section-description">
            Lo que tienes por delante cada mañana, sin tener que preguntarlo. Llega por Telegram.
          </p>
          <app-briefing-settings />
        </p-card>

        <!-- ─── Revisión semanal ─────────────────────────────────────── -->
        <p-card id="revision-semanal">
          <div class="section-header">
            <i class="pi pi-check-circle"></i>
            <h2>Revisión semanal</h2>
          </div>
          <p class="section-description">
            Un recordatorio para repasar la semana: la bandeja, lo vencido, lo que viene y las notas en marcha.
          </p>
          <app-weekly-review-settings />
        </p-card>

        <!-- ─── Calendario ───────────────────────────────────────────── -->
        <p-card id="calendario">
          <div class="section-header">
            <i class="pi pi-calendar"></i>
            <h2>Calendario</h2>
          </div>
          <p class="section-description">
            Lo que tienes en el día, para que el briefing y el asistente lo tengan en cuenta. Synap solo lo lee.
          </p>
          <app-calendar-settings />
        </p-card>

        <!-- ─── Kash ─────────────────────────────────────────────────── -->
        @if (settingsStore.kash()?.available) {
          <p-card id="kash">
            <div class="section-header">
              <i class="pi pi-wallet"></i>
              <h2>Kash</h2>
            </div>
            <p class="section-description">
              Los avisos de tu dinero en «Hoy»: cuentas que quedarán en negativo, cargos, presupuestos y subidas de precio.
            </p>
            <app-kash-settings />
          </p-card>
        }

        <!-- ─── Telegram ─────────────────────────────────────────────── -->
        <p-card id="telegram">
          <div class="section-header">
            <i class="pi pi-send"></i>
            <h2>Telegram</h2>
          </div>
          <p class="section-description">
            El canal por el que Synap te avisa de tus recordatorios. Conecta tu cuenta una vez y te llegarán ahí.
          </p>
          <app-telegram-settings />
        </p-card>

        <!-- ─── Atajo de iOS ─────────────────────────────────────────── -->
        <p-card id="ios">
          <div class="section-header">
            <i class="pi pi-mobile"></i>
            <h2>Atajo de iOS</h2>
            @if (tokenStatus()?.hasToken) {
              <p-tag severity="success" value="Token activo" />
            } @else if (tokenStatus()) {
              <p-tag severity="secondary" value="Sin token" />
            }
          </div>
          <p class="section-description">
            Un token personal permite capturar notas desde el menú Compartir del iPhone sin iniciar sesión.
            <a [href]="iosDocsUrl" target="_blank" rel="noopener">Cómo configurar el atajo</a>.
          </p>

          @if (tokenStatus()?.hasToken && tokenStatus()?.createdAt) {
            <p class="section-description" style="margin-bottom: 1rem">
              Generado el {{ formatDate(tokenStatus()!.createdAt!) }}. Por seguridad no se puede volver a mostrar.
            </p>
          }

          <p-button
            [label]="tokenStatus()?.hasToken ? 'Regenerar token' : 'Generar token'"
            icon="pi pi-refresh"
            [severity]="tokenStatus()?.hasToken ? 'secondary' : 'primary'"
            [outlined]="!!tokenStatus()?.hasToken"
            [loading]="generatingToken()"
            (onClick)="requestToken()"
          />

          @if (revealedToken()) {
            <div class="token-reveal">
              <input pInputText [value]="revealedToken()" readonly aria-label="Token personal" (focus)="$any($event.target).select()" />
              <p-button icon="pi pi-copy" label="Copiar" (onClick)="copyToken()" />
            </div>
            <p-message severity="warn" size="small">Cópialo ahora: es la única vez que se muestra.</p-message>
          }
        </p-card>

        <!-- ─── Apariencia ─────────────────────────────────────────── -->
        <p-card id="appearance">
          <div class="section-header">
            <i class="pi pi-palette"></i>
            <h2>Apariencia</h2>
          </div>
          <p class="section-description">Se guarda en este dispositivo. "Sistema" sigue el modo claro u oscuro de tu dispositivo.</p>
          <p-selectbutton
            [options]="themeOptions"
            [ngModel]="themeService.preference()"
            (ngModelChange)="themeService.setPreference($event)"
            optionLabel="label"
            optionValue="value"
            [allowEmpty]="false"
            aria-label="Tema"
          >
            <ng-template #item let-option>
              <i [class]="option.icon"></i>
              <span>{{ option.label }}</span>
            </ng-template>
          </p-selectbutton>
          <div class="sound-toggle">
            <p-toggleswitch
              [ngModel]="completionSound.enabled()"
              (ngModelChange)="completionSound.setEnabled($event)"
              inputId="completion-sound"
            />
            <label for="completion-sound">Sonido al completar</label>
          </div>
        </p-card>

        <!-- ─── Cuenta ──────────────────────────────────────────────── -->
        <p-card id="account">
          <div class="section-header">
            <i class="pi pi-user"></i>
            <h2>Cuenta</h2>
          </div>
          <app-account-settings [email]="settings.email" />
        </p-card>
      </div>
    }
  `,
})
export class SettingsPage implements OnInit {
  protected readonly settingsStore = inject(SettingsStore);
  protected readonly themeService = inject(ThemeService);
  protected readonly completionSound = inject(CompletionSoundService);
  private readonly authService = inject(AuthService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly formBuilder = inject(FormBuilder);

  protected readonly groqKeysUrl = GROQ_KEYS_URL;
  protected readonly themeOptions: { label: string; value: ThemePreference; icon: string }[] = [
    { label: 'Claro', value: 'light', icon: 'pi pi-sun' },
    { label: 'Oscuro', value: 'dark', icon: 'pi pi-moon' },
    { label: 'Sistema', value: 'system', icon: 'pi pi-desktop' },
  ];
  protected readonly iosDocsUrl = IOS_SHORTCUT_DOCS_URL;

  protected readonly keyForm = this.formBuilder.nonNullable.group({
    apiKey: ['', [Validators.required, Validators.minLength(8)]],
  });

  protected readonly editingKey = signal(false);
  protected readonly keyError = signal<string | null>(null);
  protected readonly pendingAction = signal<'save' | 'delete' | null>(null);

  protected readonly tokenStatus = signal<ApiTokenStatus | null>(null);
  protected readonly revealedToken = signal<string | null>(null);
  protected readonly generatingToken = signal(false);

  protected readonly modelOptions = computed<ModelOption[]>(() => {
    const ai = this.settingsStore.settings()?.ai;
    if (!ai) return [];

    const models = this.settingsStore.models();
    const options: ModelOption[] = [
      {
        label: `Por defecto (${ai.defaultGroqModel})`,
        value: null,
        supportsActions: models.find((m) => m.id === ai.defaultGroqModel)?.supportsActions,
      },
      ...models.map((model) => ({ label: model.id, value: model.id, supportsActions: model.supportsActions })),
    ];

    // Keep the saved model selectable/visible even if Groq stopped listing it.
    if (ai.groqModel && !models.some((m) => m.id === ai.groqModel)) {
      options.push({ label: `${ai.groqModel} (no disponible)`, value: ai.groqModel });
    }
    return options;
  });

  protected readonly selectedModelUnavailable = computed(() => {
    const model = this.settingsStore.settings()?.ai.groqModel;
    return (
      !!model &&
      !this.settingsStore.modelsLoading() &&
      this.settingsStore.models().length > 0 &&
      !this.settingsStore.models().some((m) => m.id === model)
    );
  });

  /** specs/user-settings "Action support shown in the picker": only said when known for sure. */
  protected readonly selectedModelLacksActions = computed(() => {
    const ai = this.settingsStore.settings()?.ai;
    if (!ai || this.settingsStore.modelsLoading()) return false;
    const selected = ai.groqModel ?? ai.defaultGroqModel;
    return this.settingsStore.models().find((m) => m.id === selected)?.supportsActions === false;
  });

  async ngOnInit(): Promise<void> {
    void this.loadTokenStatus();
    await this.settingsStore.load();
    void this.settingsStore.loadModels();
    this.scrollToFragment();
  }

  protected startEditingKey(): void {
    this.keyForm.reset();
    this.keyError.set(null);
    this.editingKey.set(true);
  }

  protected cancelEditingKey(): void {
    this.keyForm.reset();
    this.keyError.set(null);
    this.editingKey.set(false);
  }

  async saveKey(): Promise<void> {
    if (this.keyForm.invalid) return;

    this.keyError.set(null);
    this.pendingAction.set('save');
    try {
      await this.settingsStore.saveGroqKey(this.keyForm.getRawValue().apiKey.trim());
      this.keyForm.reset();
      this.editingKey.set(false);
      this.notifications.success('API key guardada', 'Ya puedes usar el asistente.');
    } catch (err) {
      this.keyError.set((err as Error).message);
    } finally {
      this.pendingAction.set(null);
    }
  }

  protected confirmDeleteKey(): void {
    this.confirmationService.confirm({
      header: 'Eliminar API key',
      message: 'El asistente dejará de funcionar hasta que guardes una nueva key. ¿Continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.deleteKey(),
    });
  }

  private async deleteKey(): Promise<void> {
    this.pendingAction.set('delete');
    try {
      await this.settingsStore.deleteGroqKey();
      this.notifications.success('API key eliminada');
    } catch (err) {
      this.notifications.error('Error', (err as Error).message);
    } finally {
      this.pendingAction.set(null);
    }
  }

  async changeModel(model: string | null): Promise<void> {
    if (model === (this.settingsStore.settings()?.ai.groqModel ?? null)) return;

    try {
      await this.settingsStore.setModel(model);
      this.notifications.success('Modelo actualizado', model ?? 'Modelo por defecto');
    } catch (err) {
      this.notifications.error('Error', (err as Error).message);
    }
  }

  protected requestToken(): void {
    if (!this.tokenStatus()?.hasToken) {
      void this.generateToken();
      return;
    }

    this.confirmationService.confirm({
      header: 'Regenerar token',
      message: 'El token actual dejará de funcionar y tendrás que actualizar el Atajo de iOS. ¿Continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Regenerar',
      rejectLabel: 'Cancelar',
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.generateToken(),
    });
  }

  private async generateToken(): Promise<void> {
    this.generatingToken.set(true);
    try {
      this.revealedToken.set(await firstValueFrom(this.authService.generateApiToken()));
      await this.loadTokenStatus();
    } catch {
      this.notifications.error('Error', 'No se pudo generar el token.');
    } finally {
      this.generatingToken.set(false);
    }
  }

  async copyToken(): Promise<void> {
    const token = this.revealedToken();
    if (!token) return;

    try {
      await navigator.clipboard.writeText(token);
      this.notifications.success('Token copiado');
    } catch {
      this.notifications.warn('No se pudo copiar', 'Selecciónalo y cópialo manualmente.');
    }
  }

  protected formatDate(value: string): string {
    return formatDateTime(value);
  }

  private async loadTokenStatus(): Promise<void> {
    try {
      this.tokenStatus.set(await firstValueFrom(this.authService.getApiTokenStatus()));
    } catch {
      this.tokenStatus.set(null);
    }
  }

  /** The content area scrolls, not the window, so router anchor scrolling can't do this. */
  private scrollToFragment(): void {
    const fragment = this.route.snapshot.fragment;
    if (!fragment) return;

    setTimeout(() => {
      this.host.nativeElement.querySelector(`#${CSS.escape(fragment)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}
