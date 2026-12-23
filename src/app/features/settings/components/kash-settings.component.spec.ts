import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { SettingsService } from '../../../core/services/api/settings.service';
import { NotificationService } from '../../../core/services/notification.service';
import { KashSettings } from '../../../core/models';
import { SettingsStore } from '../store/settings.store';
import { KashSettingsComponent } from './kash-settings.component';

const OFF: KashSettings = { available: true, connection: null };
const ON: KashSettings = {
  available: true,
  connection: { tokenLast4: 'a1B2', connectedAt: '2026-12-23T09:00:00', needsReconnect: false, inBriefing: false, inAssistant: false },
};
const with_ = (over: Partial<NonNullable<KashSettings['connection']>>): KashSettings => ({ ...ON, connection: { ...ON.connection!, ...over } });
const refused = (message: string) => throwError(() => new HttpErrorResponse({ status: 400, error: { error: { message } } }));

/** conexion-y-avisos-kash 2.1 (specs/conexion-kash «Ajustes de Kash en Configuración»). */
describe('KashSettingsComponent', () => {
  const service = { get: vi.fn(), connectKash: vi.fn(), setKashBriefing: vi.fn(), setKashAssistant: vi.fn(), disconnectKash: vi.fn() };
  const confirm = vi.fn();
  const notifications = { success: vi.fn() };

  async function render(kash: KashSettings) {
    service.get.mockReturnValue(of({ email: 'a@b.c', kash }));
    await TestBed.inject(SettingsStore).load();
    const fixture = TestBed.createComponent(KashSettingsComponent);
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    return {
      settle,
      text: () => el.textContent!.replace(/\s+/g, ' '),
      token: () => el.querySelector<HTMLInputElement>('#kash-token'),
      toggle: (id = 'kash-briefing') => el.querySelector<HTMLInputElement>(`#${id}`)!,
      button: (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label),
      async submit(value: string) {
        const input = el.querySelector<HTMLInputElement>('#kash-token')!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        el.querySelector('form')!.dispatchEvent(new Event('submit'));
        await settle();
        await settle();
      },
    };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: SettingsService, useValue: service },
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: NotificationService, useValue: notifications },
      ],
    });
  });

  it('sin conectar, pide un token de solo lectura', async () => {
    const page = await render(OFF);
    expect(page.text()).toContain('Sin conectar');
    expect(page.text()).toContain('solo lectura');
    expect(page.button('Desconectar')).toBeUndefined();
  });

  it('al conectar enseña «Conectado» y el token no se queda en la página', async () => {
    service.connectKash.mockReturnValue(of(ON));
    const page = await render(OFF);
    await page.submit('  kash_token_de_prueba_a1B2 ');

    expect(service.connectKash).toHaveBeenCalledWith('kash_token_de_prueba_a1B2');
    expect(page.text()).toContain('Conectado');
    expect(page.text()).toContain('…a1B2');
    expect(page.text()).not.toContain('kash_token');
    expect(page.token()).toBeNull();
  });

  it('un token rechazado enseña el motivo y sigue sin conectar', async () => {
    service.connectKash.mockReturnValue(refused('Kash ha rechazado el token.'));
    const page = await render(OFF);
    await page.submit('kash_token_de_prueba_a1B2');

    expect(page.text()).toContain('Kash ha rechazado el token.');
    expect(page.text()).toContain('Sin conectar');
  });

  it('si hay que reconectar lo dice y deja pegar otro token', async () => {
    const page = await render(with_({ needsReconnect: true }));
    expect(page.text()).toContain('Hay que reconectar');
    expect(page.button('Reconectar')).toBeDefined();
  });

  it('avisa de que los importes van por Telegram y guarda el ajuste', async () => {
    service.setKashBriefing.mockReturnValue(of(with_({ inBriefing: true })));
    const page = await render(ON);
    expect(page.toggle().checked).toBe(false);
    expect(page.text()).toContain('los importes se envían por Telegram');

    page.toggle().click();
    await page.settle();
    expect(service.setKashBriefing).toHaveBeenCalledWith(true);
    expect(page.toggle().checked).toBe(true);
  });

  it('si el ajuste no se guarda, el interruptor vuelve a su sitio', async () => {
    service.setKashBriefing.mockReturnValue(refused('No se pudo.'));
    const page = await render(ON);
    page.toggle().click();
    await page.settle();
    await page.settle();
    expect(page.toggle().checked).toBe(false);
    expect(page.text()).toContain('No se pudo.');
  });

  /** finanzas-en-asistente 1.1. */
  it('el permiso del asistente nace apagado, avisa de Groq y no toca el del briefing', async () => {
    service.setKashAssistant.mockReturnValue(of(with_({ inAssistant: true })));
    const page = await render(ON);
    expect(page.toggle('kash-assistant').checked).toBe(false);
    expect(page.text()).toContain('se envían a Groq');

    page.toggle('kash-assistant').click();
    await page.settle();
    expect(service.setKashAssistant).toHaveBeenCalledWith(true);
    expect(page.toggle('kash-assistant').checked).toBe(true);
    expect(page.toggle().checked).toBe(false);
  });

  it('si el permiso no se guarda, vuelve a apagarse', async () => {
    service.setKashAssistant.mockReturnValue(refused('No se pudo.'));
    const page = await render(ON);
    page.toggle('kash-assistant').click();
    await page.settle();
    await page.settle();
    expect(page.toggle('kash-assistant').checked).toBe(false);
    expect(page.text()).toContain('No se pudo.');
  });

  it('desconecta solo tras confirmar', async () => {
    service.disconnectKash.mockReturnValue(of(OFF));
    const page = await render(ON);
    page.button('Desconectar')!.click();
    expect(service.disconnectKash).not.toHaveBeenCalled();

    confirm.mock.calls[0][0].accept();
    await page.settle();
    expect(page.text()).toContain('Sin conectar');
  });
});

/** Las rutas y lo que la API omite. */
describe('SettingsService: Kash', () => {
  it('usa sus rutas y lee una API sin el bloque como que no se ofrece', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(SettingsService);
    const http = TestBed.inject(HttpTestingController);
    const seen: unknown[] = [];

    service.get().subscribe((s) => seen.push(s.kash));
    http.expectOne((r) => r.url.endsWith('/settings')).flush({ value: { ai: {} } });
    service.connectKash('x').subscribe((k) => seen.push(k));
    const put = http.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/settings/kash'));
    expect(put.request.body).toEqual({ token: 'x' });
    put.flush({ value: ON });
    service.setKashBriefing(true).subscribe();
    expect(http.expectOne((r) => r.url.endsWith('/settings/kash/briefing')).request.body).toEqual({ include: true });
    service.setKashAssistant(true).subscribe((k) => seen.push(k?.connection?.inAssistant));
    // Una API anterior al permiso no lo manda: es que no está dado.
    const { inAssistant: _, ...before } = ON.connection!;
    const permission = http.expectOne((r) => r.url.endsWith('/settings/kash/assistant'));
    expect(permission.request.body).toEqual({ allow: true });
    permission.flush({ value: { available: true, connection: before } });
    service.disconnectKash().subscribe((k) => seen.push(k));
    http.expectOne((r) => r.method === 'DELETE' && r.url.endsWith('/settings/kash')).flush({ value: { available: true } });

    expect(seen).toEqual([{ available: false, connection: null }, ON, false, OFF]);
  });
});
