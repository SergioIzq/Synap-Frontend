import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, of, throwError } from 'rxjs';
import { SettingsService } from '../../../core/services/api/settings.service';
import { AiModelUsage, AiUsage } from '../../../core/models';
import { AiUsageComponent } from './ai-usage.component';

const soon = () => new Date(Date.now() + 60_000).toISOString();

const model = (changes: Partial<AiModelUsage> = {}): AiModelUsage => ({
  model: 'qwen/qwen3.8-27b',
  requests: 12,
  inputTokens: 34_000,
  cachedTokens: 0,
  outputTokens: 500,
  limit: null,
  ...changes,
});

const usage = (...models: AiModelUsage[]): AiUsage => ({
  day: '2026-12-22',
  requests: models.reduce((sum, m) => sum + m.requests, 0),
  inputTokens: models.reduce((sum, m) => sum + m.inputTokens, 0),
  cachedTokens: models.reduce((sum, m) => sum + m.cachedTokens, 0),
  outputTokens: models.reduce((sum, m) => sum + m.outputTokens, 0),
  models,
});

/** optimizar-asistente 2.2. */
describe('AiUsageComponent', () => {
  let aiUsage: ReturnType<typeof vi.fn<() => Observable<AiUsage>>>;

  async function render() {
    const fixture = TestBed.createComponent(AiUsageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const text = (fixture: Awaited<ReturnType<typeof render>>) =>
    ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');

  beforeEach(() => {
    aiUsage = vi.fn(() => of(usage()));
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), { provide: SettingsService, useValue: { aiUsage } }],
    });
  });

  it('muestra cero si hoy no se ha usado', async () => {
    const content = text(await render());

    expect(content).toContain('0 peticiones · 0 tokens');
    expect(content).not.toContain('Quedan');
  });

  it('muestra las peticiones, los tokens y las que quedan', async () => {
    aiUsage.mockReturnValue(of(usage(model({ cachedTokens: 2_000, limit: { total: 1000, remaining: 987, resetsAt: soon() } }))));

    const content = text(await render());

    expect(content).toContain('12 peticiones · 34.500 tokens');
    expect(content).toContain('2.000 de esos tokens, en caché');
    expect(content).toContain('Quedan 987 de 1.000 peticiones al día');
    expect(content).toContain('como la captura');
  });

  it('sin límite comunicado no dice cuántas quedan', async () => {
    aiUsage.mockReturnValue(of(usage(model({ requests: 1 }))));

    const content = text(await render());

    expect(content).toContain('1 petición ·');
    expect(content).not.toContain('Quedan');
  });

  it('no presenta como vigente un límite que ya se ha renovado', async () => {
    aiUsage.mockReturnValue(of(usage(model({ limit: { total: 1000, remaining: 3, resetsAt: '2026-01-01T00:00:00' } }))));

    expect(text(await render())).not.toContain('Quedan');
  });

  it('con varios modelos separa las peticiones de cada uno', async () => {
    aiUsage.mockReturnValue(of(usage(model(), model({ model: 'otro/modelo', requests: 3 }))));

    const content = text(await render());

    expect(content).toContain('15 peticiones');
    expect(content).toContain('qwen/qwen3.8-27b · 12 peticiones');
    expect(content).toContain('otro/modelo · 3 peticiones');
  });

  it('dice que no se ha podido cargar y deja reintentar', async () => {
    aiUsage.mockReturnValueOnce(throwError(() => new Error('500')));
    const fixture = await render();
    expect(text(fixture)).toContain('No se ha podido cargar el consumo');

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture)).toContain('0 peticiones');
    expect(text(fixture)).not.toContain('No se ha podido');
  });

  it('al cambiar la clave vuelve a cargarlo', async () => {
    const fixture = await render();

    fixture.componentRef.setInput('keyUpdatedAt', '2026-12-22T10:00:00');
    await fixture.whenStable();

    expect(aiUsage).toHaveBeenCalledTimes(2);
  });
});
