import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { Habit, HabitInput } from '../../../core/models';
import { HabitService } from '../../../core/services/api/habit.service';
import { HabitDialogComponent } from '../components/habit-dialog.component';
import { HabitsPage } from './habits.page';

// Lunes 28 de diciembre de 2026.
const today = '2026-12-28';

const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Gimnasio',
  icon: null,
  color: 'sky',
  frequency: 'weekdays',
  startTime: null,
  durationMinutes: null,
  days: [1, 3, 5],
  createdOn: today,
  archivedAt: null,
  scheduledToday: true,
  doneToday: false,
  currentStreak: 0,
  bestStreak: 0,
  completionRate: null,
  checks: [],
  ...over,
});

/** tarjeta-de-habitos 1.4 y 1.5: un test por escenario de specs/habitos. */
describe('HabitsPage', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  async function render(item: Habit) {
    service = {
      list: vi.fn(() => of({ date: today, items: [item] })),
      setDay: vi.fn((_id: string, day: string, done: boolean) =>
        of({
          ...item,
          doneToday: done,
          checks: done ? [day] : [],
          currentStreak: done ? 1 : 0,
          bestStreak: done ? 1 : 0,
          completionRate: done ? 100 : null,
        }),
      ),
      delete: vi.fn(() => of(undefined)),
      update: vi.fn((_id: string, input: HabitInput) => of({ ...item, ...input, days: input.days ?? item.days })),
    };
    TestBed.configureTestingModule({ providers: [ConfirmationService, { provide: HabitService, useValue: service }] });
    const fixture = TestBed.createComponent(HabitsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = (label: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
    const click = async (label: string) => {
      button(label)!.click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, card: el.querySelector('article')!, button, click };
  }

  it('un hábito recién creado dice que no hay datos, sin porcentaje ni historial', async () => {
    const { card } = await render(habit());

    expect(card.textContent).toContain('Aún no hay datos');
    expect(card.textContent).not.toContain('%');
    expect(card.textContent).not.toContain('undefined');
    expect(card.querySelectorAll('.cell')).toHaveLength(7);
    expect(card.querySelector('details')).toBeNull();
  });

  it('«Marcar hoy» lo da por cumplido, y pulsarlo otra vez lo deja pendiente', async () => {
    const { card, button, click } = await render(habit());

    await click('Marcar hoy');
    expect(service['setDay']).toHaveBeenLastCalledWith('h1', today, true);
    expect(button('Cumplido hoy')).toBeDefined();
    expect(card.querySelector('.large .cell.done')).not.toBeNull();
    expect(Array.from(card.querySelectorAll('.stats strong')).map((s) => s.textContent?.replace(/\s/g, ' '))).toEqual(['1', '1', '100 %']);

    await click('Cumplido hoy');
    expect(service['setDay']).toHaveBeenLastCalledWith('h1', today, false);
    expect(button('Marcar hoy')).toBeDefined();
    expect(card.querySelector('.large .cell.pending')).not.toBeNull();
  });

  it('si hoy no está programado, dice que no toca y no deja marcarlo', async () => {
    const { card, button } = await render(habit({ days: [2, 4], scheduledToday: false }));

    expect(card.textContent).toContain('Hoy no toca');
    expect(button('Marcar hoy')).toBeUndefined();
  });

  it('el historial está plegado y empieza en la semana de creación, con los días previos en blanco', async () => {
    // Miércoles de hace tres semanas.
    const { card } = await render(habit({ createdOn: '2026-12-09', completionRate: 0 }));
    const history = card.querySelector('details')!;

    expect(history.open).toBe(false);
    expect(history.querySelectorAll('.cell')).toHaveLength(21);
    expect(Array.from(history.querySelectorAll('.cell')).slice(0, 3).map((c) => c.classList.contains('before'))).toEqual([true, true, false]);
  });

  it('un hábito antiguo enseña las 7 semanas anteriores', async () => {
    const { card } = await render(habit({ createdOn: '2025-12-01', completionRate: 0 }));

    expect(card.querySelectorAll('details .cell')).toHaveLength(49);
  });

  it('un día anterior se marca desde el historial', async () => {
    const { card } = await render(habit({ createdOn: '2025-12-01', completionRate: 0 }));

    card.querySelector<HTMLButtonElement>('details button[title*="25 de diciembre"]')!.click();

    expect(service['setDay']).toHaveBeenCalledWith('h1', '2026-12-25', true);
  });

  /** habitos-con-hora 2.2. */
  describe('hora', () => {
    async function openEdit(item: Habit) {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
      const page = await render(item);
      const settle = async () => {
        page.fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve));
        await page.fixture.whenStable();
        page.fixture.detectChanges();
      };
      page.el.querySelector<HTMLButtonElement>('button[aria-label="Acciones de Gimnasio"]')!.click();
      await settle();
      document.querySelector<HTMLElement>('.p-menu-item-link')!.click();
      await settle();
      const button = (label: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('.p-dialog button')).find((b) => b.textContent!.trim() === label);
      const press = async (label: string) => { button(label)!.click(); await settle(); };
      return { ...page, settle, button, press };
    }

    it('al añadirla propone 1 hora y no deja guardar hasta elegir cuándo empieza', async () => {
      const { fixture, card, settle, button, press } = await openEdit(habit());
      await press('Añadir hora');
      expect(button('Guardar')!.disabled).toBe(true);

      fixture.debugElement.query(By.directive(HabitDialogComponent)).componentInstance['startTime'].set('18:00');
      await settle();
      await press('Guardar');

      expect(service['update']).toHaveBeenCalledWith('h1', expect.objectContaining({ startTime: '18:00', durationMinutes: 60 }));
      expect(card.querySelector('.freq')!.textContent).toContain('18:00 a 19:00');
    });

    it('si el servidor la rechaza, el diálogo sigue abierto con su mensaje', async () => {
      const { press } = await openEdit(habit({ startTime: '23:30', durationMinutes: 60 }));
      service['update'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: { message: 'El hábito tiene que terminar el mismo día.' } } })));
      await press('Guardar');

      expect(document.querySelector('.p-dialog [role=alert]')!.textContent).toContain('El hábito tiene que terminar el mismo día.');
    });

    it('al quitarla guarda el hábito sin hora', async () => {
      const { card, press } = await openEdit(habit({ startTime: '18:00', durationMinutes: 90 }));
      expect(card.querySelector('.freq')!.textContent).toContain('18:00 a 19:30');
      await press('Quitar la hora');
      await press('Guardar');

      expect(service['update']).toHaveBeenCalledWith('h1', expect.objectContaining({ startTime: null, durationMinutes: null }));
      expect(card.querySelector('.freq')!.textContent).not.toContain('18:00');
    });
  });

  it('borrar desde el menú pide confirmación antes', async () => {
    const { el, fixture } = await render(habit());
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');

    el.querySelector<HTMLButtonElement>('button[aria-label="Acciones de Gimnasio"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const items = Array.from(document.querySelectorAll<HTMLElement>('.p-menu-item-link'));
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Editar', 'Archivar', 'Borrar']);
    items[2].click();

    expect(confirm).toHaveBeenCalledOnce();
    expect(service['delete']).not.toHaveBeenCalled();
    confirm.mock.calls[0][0].accept!();
    expect(service['delete']).toHaveBeenCalledWith('h1');
  });
});
