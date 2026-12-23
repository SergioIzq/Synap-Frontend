import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { Subject, of } from 'rxjs';
import { InboxService } from '../../../core/services/api/inbox.service';
import { NoteService } from '../../../core/services/api/note.service';
import { TaskService } from '../../../core/services/api/task.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ReviewMoney } from '../../../core/models';
import { ReviewPage } from './review.page';

const none = { items: [], total: 0 };
const QUIET: NonNullable<ReviewMoney['week']> = {
  lastDays: 180, previousDays: 120, changes: [{ category: 'Comida', current: 150, previous: 60 }],
  monthSpent: 560, monthUsual: 500, accounts: [], budgets: [], risingCategories: [], priceIncreases: [],
  charges: [{ concept: 'Seguro', amount: 340, day: '2026-12-24' }], points: 0,
};
const ok = (over: Partial<typeof QUIET> = {}): ReviewMoney => ({ status: 'ok', week: { ...QUIET, ...over }, webUrl: 'https://kash.example' });

/** dinero-en-revision-semanal 2.1 (specs/revision-semanal «[FRONT] Página Revisión semanal»). */
describe('ReviewPage: Dinero', () => {
  const service = { review: vi.fn(), reviewMoney: vi.fn(), completeReview: vi.fn() };

  async function render(money: ReviewMoney | Subject<ReviewMoney>) {
    service.review.mockReturnValue(of({ date: '2026-12-23', lastCompletedAt: null, inbox: none, overdue: none, upcoming: none, notes: none }));
    service.reviewMoney.mockReturnValue(money instanceof Subject ? money : of(money));
    service.completeReview.mockReturnValue(of('2026-12-23T10:00:00'));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        ConfirmationService,
        { provide: InboxService, useValue: service },
        { provide: TaskService, useValue: {} },
        { provide: NoteService, useValue: {} },
        { provide: NotificationService, useValue: { success: vi.fn(), info: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ReviewPage);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    const click = async (label: string) => {
      button(label)!.click();
      await settle();
    };
    return { settle, button, click, el, text: () => el.textContent!.replace(/\s+/g, ' ').replace(/\u00a0/g, ' ') };
  }

  async function toNotes(page: Awaited<ReturnType<typeof render>>) {
    for (let i = 0; i < 3; i++) await page.click('Siguiente');
  }

  it('es el último paso, con las comparaciones, los cargos y el enlace a Kash', async () => {
    const page = await render(ok());
    await toNotes(page);
    expect(page.button('Revisión completada')).toBeUndefined();
    await page.click('Siguiente');

    expect(page.el.querySelector('h2')!.textContent).toBe('Dinero (0)');
    const text = page.text();
    expect(text).toContain('No hay nada por revisar');
    expect(text).toContain('Últimos 7 días: 180,00 €');
    expect(text).toContain('Has gastado 60,00 € más');
    expect(text).toContain('Comida150,00 €, 90,00 € más');
    expect(text).toContain('A estas alturas sueles llevar 500,00 €');
    expect(text).toContain('Seguro: 340,00 €');
    expect(text).not.toContain('%');
    expect(page.el.querySelector<HTMLAnchorElement>('a.open')!.href).toBe('https://kash.example/');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await page.click('Revisión completada');
    expect(service.completeReview).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/app/hoy']);
  });

  it('enseña cada punto por revisar', async () => {
    const page = await render(ok({
      points: 4, previousDays: 0, monthUsual: 0, charges: [],
      accounts: [{ name: 'Nómina', firstNegativeOn: '2026-12-28', lowestBalance: -40.5 }],
      budgets: [{ category: 'Ocio', spent: 130, limit: 100 }],
      risingCategories: [{ category: 'Ropa', spent: 90, usual: 30 }],
      priceIncreases: [{ concept: 'Streaming', previousAmount: 12.99, newAmount: 14.99 }],
    }));
    await toNotes(page);
    await page.click('Siguiente');

    const text = page.text();
    expect(text).toContain('Dinero (4)');
    for (const part of ['Nómina quedará en negativo', 'Ocio: presupuesto superado', 'Ropa: gastas más de lo habitual', 'Streaming ha subido']) {
      expect(text).toContain(part);
    }
    expect(text).toContain('Aún no hay meses anteriores');
    expect(text).toContain('No hay cargos programados');
  });

  it('sin Kash, las notas son el último paso', async () => {
    const page = await render({ status: 'not_connected' });
    await toNotes(page);
    expect(page.text()).not.toContain('Dinero');
    expect(page.button('Revisión completada')).toBeDefined();
  });

  it('si Kash tarda, los otros pasos ya se pueden recorrer', async () => {
    const pending = new Subject<ReviewMoney>();
    const page = await render(pending);
    await toNotes(page);
    expect(page.button('Revisión completada')).toBeDefined();

    pending.next(ok());
    pending.complete();
    await page.settle();
    expect(page.button('Siguiente')).toBeDefined();
  });

  it('si no se puede consultar lo dice, deja reintentar y completar', async () => {
    const page = await render({ status: 'unavailable' });
    await toNotes(page);
    await page.click('Siguiente');
    expect(page.text()).toContain('No se ha podido consultar Kash');
    expect(page.el.querySelector('h2')!.textContent).toBe('Dinero');
    expect(page.button('Revisión completada')).toBeDefined();

    service.reviewMoney.mockReturnValue(of(ok()));
    await page.click('Reintentar');
    expect(page.text()).toContain('Últimos 7 días');
  });
});
