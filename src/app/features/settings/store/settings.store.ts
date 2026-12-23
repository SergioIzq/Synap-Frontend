import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { SettingsService } from '../../../core/services/api/settings.service';
import { AiSettings, BriefingSettings, CalendarSettings, KashSettings, LlmModel, UserSettings } from '../../../core/models';
import { apiErrorMessage } from '../../../core/utils/http-errors';

/**
 * Plain signals, same shape as the other stores (see AuthStore's comment). Root-provided
 * because the assistant page also reads `hasGroqKey` to decide whether to show its warning.
 * Pages call `load()` on entry rather than trusting a cached value: after a logout/login on the
 * same device the cache would belong to the previous user.
 */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly settingsService = inject(SettingsService);

  private readonly _settings = signal<UserSettings | null>(null);
  private readonly _models = signal<LlmModel[]>([]);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _modelsLoading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _modelsError = signal<string | null>(null);
  private readonly _calendar = signal<CalendarSettings | null>(null);

  readonly settings = this._settings.asReadonly();
  readonly models = this._models.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly modelsLoading = this._modelsLoading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly modelsError = this._modelsError.asReadonly();

  /**
   * The calendar connection, null until it has been read. Its own signal rather than part of the
   * settings block: it is fetched by its own endpoint, so a page that never shows it never asks
   * for it (specs/calendar-integration).
   */
  readonly calendar = this._calendar.asReadonly();

  readonly loaded = computed(() => this._settings() !== null);
  readonly calendarConnected = computed(() => this._calendar()?.connection != null);
  readonly hasGroqKey = computed(() => this._settings()?.ai.hasGroqKey ?? false);
  readonly briefing = computed(() => this._settings()?.briefing ?? null);
  readonly weeklyReview = computed(() => this._settings()?.weeklyReview ?? null);
  readonly kash = computed(() => this._settings()?.kash ?? null);

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      this._settings.set(await firstValueFrom(this.settingsService.get()));
    } catch (err) {
      this._error.set(extractErrorMessage(err, 'No se pudo cargar tu configuración.'));
    } finally {
      this._loading.set(false);
    }
  }

  /** Throws with a user-facing message on failure, so the page can show it next to the form. */
  async saveGroqKey(apiKey: string): Promise<void> {
    await this.mutateAi(() => this.settingsService.saveGroqKey(apiKey), 'No se pudo guardar la API key.');
    await this.loadModels();
  }

  async deleteGroqKey(): Promise<void> {
    await this.mutateAi(() => this.settingsService.deleteGroqKey(), 'No se pudo eliminar la API key.');
    this._models.set([]);
  }

  async setModel(model: string | null): Promise<void> {
    await this.mutateAi(() => this.settingsService.setModel(model), 'No se pudo cambiar el modelo.');
  }

  async loadModels(): Promise<void> {
    if (!this.hasGroqKey()) {
      this._models.set([]);
      return;
    }

    this._modelsLoading.set(true);
    this._modelsError.set(null);
    try {
      this._models.set(await firstValueFrom(this.settingsService.listModels()));
    } catch (err) {
      this._models.set([]);
      this._modelsError.set(extractErrorMessage(err, 'No se pudieron cargar los modelos disponibles.'));
    } finally {
      this._modelsLoading.set(false);
    }
  }

  /** Turns the morning briefing on or off and sets the local hour it arrives (specs/briefing). */
  async setBriefing(enabled: boolean, hour: number | null): Promise<void> {
    this._saving.set(true);
    try {
      const briefing = await firstValueFrom(this.settingsService.setBriefing(enabled, hour));
      this._settings.update((settings) => (settings ? { ...settings, briefing } : settings));
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'No se pudo guardar el briefing.'));
    } finally {
      this._saving.set(false);
    }
  }

  /** Activa o apaga el aviso de la revisión semanal, con su día y su hora (specs/revision-semanal). */
  async setWeeklyReview(enabled: boolean, day: number | null, hour: number | null): Promise<void> {
    this._saving.set(true);
    try {
      const weeklyReview = await firstValueFrom(this.settingsService.setWeeklyReview(enabled, day, hour));
      this._settings.update((settings) => (settings ? { ...settings, weeklyReview } : settings));
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'No se pudo guardar el aviso semanal.'));
    } finally {
      this._saving.set(false);
    }
  }

  /**
   * Sends the briefing now. Nothing in the stored settings changes: asking for one never consumes
   * the day's automatic briefing (specs/briefing "Asking does not consume the day").
   */
  async sendBriefingNow(): Promise<void> {
    this._saving.set(true);
    try {
      await firstValueFrom(this.settingsService.sendBriefingNow());
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'No se pudo enviar el briefing.'));
    } finally {
      this._saving.set(false);
    }
  }

  // ---- Kash (specs/conexion-kash) ----

  async connectKash(token: string): Promise<void> {
    await this.mutateKash(() => this.settingsService.connectKash(token), 'No se pudo conectar Kash.');
  }

  async setKashBriefing(include: boolean): Promise<void> {
    await this.mutateKash(() => this.settingsService.setKashBriefing(include), 'No se pudo guardar el ajuste.');
  }

  async setKashAssistant(allow: boolean): Promise<void> {
    await this.mutateKash(() => this.settingsService.setKashAssistant(allow), 'No se pudo guardar el ajuste.');
  }

  async disconnectKash(): Promise<void> {
    await this.mutateKash(() => this.settingsService.disconnectKash(), 'No se pudo desconectar Kash.');
  }

  private async mutateKash(request: () => Observable<KashSettings>, fallback: string): Promise<void> {
    this._saving.set(true);
    try {
      const kash = await firstValueFrom(request());
      this._settings.update((settings) => (settings ? { ...settings, kash } : settings));
    } catch (err) {
      throw new Error(extractErrorMessage(err, fallback));
    } finally {
      this._saving.set(false);
    }
  }

  // ---- The calendar (specs/calendar-integration) ----

  async loadCalendar(): Promise<void> {
    this._calendar.set(await firstValueFrom(this.settingsService.calendar()));
  }

  /**
   * Throws with a user-facing message when the server refuses - which it does whenever it could
   * not read the calendar - leaving the previous connection state exactly as it was, because that
   * is what the server did too (specs/calendar-integration "Credentials the calendar rejects").
   */
  async connectCalDavCalendar(url: string, username: string, password: string): Promise<void> {
    await this.mutateCalendar(
      () => this.settingsService.connectCalDavCalendar(url, username, password),
      'No se pudo conectar el calendario.');
  }

  async disconnectCalendar(): Promise<void> {
    await this.mutateCalendar(() => this.settingsService.disconnectCalendar(), 'No se pudo desconectar el calendario.');
  }

  private async mutateCalendar(request: () => Observable<CalendarSettings>, fallback: string): Promise<void> {
    this._saving.set(true);
    try {
      this._calendar.set(await firstValueFrom(request()));
    } catch (err) {
      // Deliberately not cleared: a refused attempt changed nothing on the server either.
      throw new Error(extractErrorMessage(err, fallback));
    } finally {
      this._saving.set(false);
    }
  }

  private async mutateAi(request: () => Observable<AiSettings>, fallback: string): Promise<void> {
    this._saving.set(true);
    try {
      const ai = await firstValueFrom(request());
      this._settings.update((settings) => (settings ? { ...settings, ai } : settings));
    } catch (err) {
      throw new Error(extractErrorMessage(err, fallback));
    } finally {
      this._saving.set(false);
    }
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 429) {
      return 'Demasiadas peticiones seguidas. Espera un momento y vuelve a intentarlo.';
    }
  }
  return apiErrorMessage(err, fallback);
}
