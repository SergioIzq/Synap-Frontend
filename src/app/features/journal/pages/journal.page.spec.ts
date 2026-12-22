import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { routes } from '../../../app.routes';
import { JournalEntry } from '../../../core/models';
import { JournalService } from '../../../core/services/api/journal.service';
import { NotificationService } from '../../../core/services/notification.service';

const TODAY = '2026-12-22';

/** diario 2.3 a 2.5 y 2.8 - specs/diario «[FRONT] Página Diario», con la ruta y la guarda reales. */
describe('JournalPage', () => {
  let harness: RouterTestingHarness;
  let el: HTMLElement;
  let written: Map<string, JournalEntry>;
  let save: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    await harness.fixture.whenStable();
  };
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text);
  const dayButton = (text: string) => [...el.querySelectorAll<HTMLButtonElement>('button.day')].find((b) => b.getAttribute('aria-label')!.includes(text))!;
  const textarea = () => el.querySelector('textarea')!;
  const write = (text: string) => {
    textarea().value = text;
    textarea().dispatchEvent(new Event('input'));
    harness.detectChanges();
  };

  beforeEach(async () => {
    written = new Map([['2026-12-03', { day: '2026-12-03', text: 'Fui al dentista', mood: 'bad' }]]);
    const items = () => [...written.values()].map((e) => ({ day: e.day, mood: e.mood, excerpt: e.text }));
    save = vi.fn((day: string, input: { text: string; mood: JournalEntry['mood'] }) => {
      written.set(day, { day, ...input });
      return of(written.get(day)!);
    });
    confirm = vi.fn();
    const journal = routes.find((r) => r.path === 'app')!.children!.find((r) => r.path === 'diario')!;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'app', children: [journal, { path: 'otra', children: [] }] }]),
        {
          provide: JournalService,
          useValue: {
            list: () => of({ today: TODAY, items: items() }),
            get: (day: string) => of({ today: TODAY, day, entry: written.get(day) ?? null }),
            search: () => of(items()),
            save,
            delete: (day: string) => of(void written.delete(day)),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn() } },
        { provide: ConfirmationService, useValue: { confirm } },
      ],
    });
    harness = await RouterTestingHarness.create('/app/diario');
    el = harness.routeNativeElement!.parentElement!;
    await settle();
  });

  it('se abre en hoy, guarda y señala el día en el mes con su ánimo', async () => {
    expect(el.querySelector('h3')!.textContent).toContain('22 de diciembre');
    expect(button('Guardar')!.disabled).toBe(true);

    write('Un buen día');
    el.querySelector<HTMLInputElement>('input[value="good"]')!.click();
    await settle();
    button('Guardar')!.click();
    await settle();

    expect(save).toHaveBeenCalledWith(TODAY, { text: 'Un buen día', mood: 'good' });
    expect(dayButton('22 de diciembre').getAttribute('aria-label')).toContain('escrito, bien');
    expect(el.textContent).toContain('Guardado');
  });

  it('elegir un día del mes abre su entrada y lo pone en la dirección; los futuros no se pueden elegir', async () => {
    expect(dayButton('23 de diciembre').disabled).toBe(true);
    expect(button('Mes siguiente')!.disabled).toBe(true);

    dayButton(' 3 de diciembre').click();
    await settle();

    expect(TestBed.inject(Router).url).toBe('/app/diario?dia=2026-12-03');
    expect(textarea().value).toBe('Fui al dentista');
    expect(el.querySelector<HTMLInputElement>('input[value="bad"]')!.checked).toBe(true);
  });

  it('con cambios sin guardar pide confirmación y, si se cancela, sigue en el mismo día con su texto', async () => {
    write('A medias');
    confirm.mockImplementation((c: Confirmation) => c.reject!());
    dayButton(' 3 de diciembre').click();
    await settle();
    expect(confirm).toHaveBeenCalledOnce();
    expect(textarea().value).toBe('A medias');
    expect(TestBed.inject(Router).url).toBe('/app/diario');

    expect(await TestBed.inject(Router).navigateByUrl('/app/otra')).toBe(false);

    confirm.mockImplementation((c: Confirmation) => c.accept!());
    dayButton(' 3 de diciembre').click();
    await settle();
    expect(textarea().value).toBe('Fui al dentista');
  });

  it('avisa al cerrar la pestaña solo si hay cambios', () => {
    const close = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(close()).toBe(false);
    write('A medias');
    expect(close()).toBe(true);
  });

  it('si falla el guardado muestra el error y conserva lo escrito', async () => {
    save.mockReturnValue(throwError(() => new Error('x')));
    write('No lo pierdas');
    button('Guardar')!.click();
    await settle();

    expect(el.textContent).toContain('No se pudo guardar la entrada.');
    expect(textarea().value).toBe('No lo pierdas');
  });

  it('borra con confirmación', async () => {
    dayButton(' 3 de diciembre').click();
    await settle();
    button('Borrar')!.click();
    expect(written.has('2026-12-03')).toBe(true);

    await (confirm.mock.calls[0][0] as Confirmation).accept!();
    await settle();

    expect(textarea().value).toBe('');
    expect(dayButton(' 3 de diciembre').getAttribute('aria-label')).not.toContain('escrito');
  });

  it('un resultado de la búsqueda abre su día', async () => {
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'dentista';
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 350));
    await settle();

    el.querySelector<HTMLAnchorElement>('.results a')!.click();
    await settle();

    expect(textarea().value).toBe('Fui al dentista');
  });
});
