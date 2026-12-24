import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { Goal } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { GoalService } from '../../../core/services/api/goal.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AreaGoalsStore } from '../store/area-goals.store';
import { AreaTasksStore } from '../store/area-tasks.store';
import { AreaGoalsComponent } from './area-goals.component';

const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({
  id, title: id, description: null, targetDate: null, measure: 'tasks', startValue: null, currentValue: null, targetValue: null,
  unit: null, progress: 0, tasksDone: 0, tasksTotal: 0, tasks: [], achievedAt: null, kashGoalId: null, kashSyncedAt: null, ...extra,
});

const savings = goal('Ahorrar', { measure: 'value', startValue: 0, currentValue: 750, targetValue: 3000, unit: '€', progress: 25 });
const outside = { id: 't9', title: 'Pintar', status: 'todo' as const, areaId: 'casa', areaName: 'Casa' };

/** objetivos-en-ambitos 2.3 a 2.6 - specs/objetivos «Sección Objetivos en la página de elemento». */
describe('AreaGoalsComponent', () => {
  let fixture: ComponentFixture<AreaGoalsComponent>;
  let el: HTMLElement;
  let goals: Goal[];
  let service: Record<'list' | 'create' | 'update' | 'setValue' | 'setAchieved' | 'delete' | 'syncKash' | 'unlinkKash' | 'kashGoals', ReturnType<typeof vi.fn>>;
  let confirmation: { confirm: ReturnType<typeof vi.fn> };
  const savedChanges = signal(0);

  async function settle(): Promise<void> {
    fixture.detectChanges();
    // Un cambio guarda y vuelve a leer: varias promesas seguidas que whenStable no espera.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function render(list: Goal[], canAdd = true): Promise<void> {
    goals = list;
    fixture = TestBed.createComponent(AreaGoalsComponent);
    fixture.componentRef.setInput('areaId', 'acme');
    fixture.componentRef.setInput('canAdd', canAdd);
    el = fixture.nativeElement;
    await TestBed.inject(AreaGoalsStore).load('acme');
    await settle();
  }

  // El diálogo de PrimeNG se pinta en el body.
  const button = (text: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes(text))!;
  const measureOption = (text: string) => Array.from(document.querySelectorAll<HTMLElement>('.p-togglebutton')).find((b) => b.textContent?.includes(text))!;
  const byLabel = (label: string) => el.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!;

  async function type(selector: string, value: string): Promise<void> {
    const field = document.querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  }

  async function submit(): Promise<void> {
    document.querySelector('.p-dialog form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  }

  beforeEach(() => {
    // jsdom no trae matchMedia y el desplegable de PrimeNG lo usa.
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    savedChanges.set(0);
    service = {
      list: vi.fn(() => of(goals)),
      create: vi.fn(() => of('nuevo')),
      update: vi.fn(() => of(undefined)),
      setValue: vi.fn(() => of(undefined)),
      setAchieved: vi.fn(() => of(undefined)),
      delete: vi.fn(() => of(undefined)),
      syncKash: vi.fn(() => of({ status: 'ok', missing: [] })),
      unlinkKash: vi.fn(() => of(undefined)),
      kashGoals: vi.fn(() => of({ status: 'not_connected', goals: [] })),
    };
    confirmation = { confirm: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        AreaGoalsStore,
        { provide: GoalService, useValue: service },
        { provide: AreaService, useValue: { tasks: vi.fn(() => of([{ id: 't1', title: 'Maquetar', areaId: 'web', areaName: 'Web' }])) } },
        { provide: AreaTasksStore, useValue: { savedChanges } },
        { provide: NotificationService, useValue: { error: vi.fn() } },
        { provide: ConfirmationService, useValue: confirmation },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  it('sin objetivos lo dice y ofrece crear uno, salvo en un elemento archivado', async () => {
    await render([]);
    expect(el.textContent).toContain('Este elemento no tiene objetivos.');
    expect(button('Nuevo objetivo')).toBeTruthy();
    fixture.destroy();

    await render([], false);
    expect(button('Nuevo objetivo')).toBeUndefined();
  });

  it('muestra el progreso y resalta solo la fecha pasada', async () => {
    await render([
      goal('Pasado', { targetDate: '2020-01-01', tasksDone: 1, tasksTotal: 3, progress: 33 }),
      goal('Futuro', { targetDate: '2999-01-01' }),
    ]);

    const [past, future] = Array.from(el.querySelectorAll('.goal'));
    expect(past.textContent).toContain('1 de 3 tareas');
    expect(past.textContent).toContain('33 %');
    expect(past.querySelector('.overdue')?.textContent).toContain('vencido');
    expect(future.querySelector('.overdue')).toBeNull();
    expect(future.textContent).toContain('Sin tareas vinculadas');
  });

  it('cambia el valor desde la tarjeta y actualiza el progreso', async () => {
    await render([savings]);
    const input = el.querySelector<HTMLInputElement>('input[type="number"]')!;
    goals = [{ ...savings, currentValue: 1500, progress: 50 }];

    input.value = '1500';
    input.dispatchEvent(new Event('change'));
    await settle();

    expect(service.setValue).toHaveBeenCalledWith('Ahorrar', 1500);
    expect(el.textContent).toContain('50 %');
  });

  it('un valor vacío o rechazado vuelve al guardado', async () => {
    await render([savings]);
    const input = el.querySelector<HTMLInputElement>('input[type="number"]')!;

    input.value = '';
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(service.setValue).not.toHaveBeenCalled();
    expect(input.value).toBe('750');

    service.setValue.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    input.value = '1.234';
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(input.value).toBe('750');
  });

  it('al completar una tarea vinculada se actualiza e invita a marcarlo como conseguido', async () => {
    await render([goal('Lanzar', { tasksDone: 1, tasksTotal: 2, progress: 50 })]);
    expect(el.textContent).not.toContain('¡Al 100 %!');

    goals = [goal('Lanzar', { tasksDone: 2, tasksTotal: 2, progress: 100 })];
    savedChanges.set(1);
    await settle();

    expect(el.textContent).toContain('2 de 2 tareas');
    button('¡Al 100 %!').click();
    await settle();
    expect(service.setAchieved).toHaveBeenCalledWith('Lanzar', true);
  });

  it('los conseguidos van plegados y se pueden reabrir', async () => {
    await render([goal('Hecho', { achievedAt: '2026-12-01T10:00:00Z', progress: 80 })]);
    expect(el.querySelector('.goal')).toBeNull();

    const toggle = button('Conseguidos (1)');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await settle();
    expect(el.querySelector('.goal')?.textContent).toContain('Conseguido el');

    button('Reabrir').click();
    await settle();
    expect(service.setAchieved).toHaveBeenCalledWith('Hecho', false);
  });

  it('borrar pide confirmación', async () => {
    await render([goal('Lanzar')]);
    byLabel('Eliminar Lanzar').click();
    expect(service.delete).not.toHaveBeenCalled();

    confirmation.confirm.mock.calls[0][0].accept();
    await settle();
    expect(service.delete).toHaveBeenCalledWith('Lanzar');
  });

  it('crea un objetivo por valor y, si falla, conserva lo escrito', async () => {
    await render([]);
    service.create.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400, error: { error: { message: 'La meta tiene que ser distinta del valor inicial.' } } })),
    );
    button('Nuevo objetivo').click();
    await settle();
    await type('#goal-title', 'Peso');
    measureOption('Por un valor').click();
    await settle();
    await type('#goal-start', '80');
    await type('#goal-target', '80');
    await submit();

    expect(document.querySelector('.p-dialog [role="alert"]')?.textContent).toContain('La meta tiene que ser distinta');
    expect(document.querySelector<HTMLInputElement>('#goal-title')!.value).toBe('Peso');

    await type('#goal-target', '75.5');
    await type('#goal-unit', 'kg');
    await submit();
    expect(service.create).toHaveBeenLastCalledWith('acme', 'value', {
      title: 'Peso', description: null, targetDate: null, startValue: 80, targetValue: 75.5, unit: 'kg',
    });
  });

  it('al editar no deja cambiar la medida y conserva una tarea vinculada de fuera del elemento', async () => {
    await render([goal('Lanzar', { tasks: [outside], tasksTotal: 1 })]);
    byLabel('Editar Lanzar').click();
    await settle();
    expect(measureOption('Por un valor')).toBeUndefined();

    document.querySelector<HTMLElement>('.p-multiselect')!.click();
    await settle();
    const options = Array.from(document.querySelectorAll('.p-multiselect-option')).map((o) => o.textContent?.trim());
    expect(options).toEqual(['Maquetar · Web', 'Pintar · Casa']);

    await submit();
    expect(service.update).toHaveBeenCalledWith('Lanzar', { title: 'Lanzar', description: null, targetDate: null, taskIds: ['t9'] });
  });

  // ---- objetivos-con-ahorro-kash 2.1 y 2.2 ----

  const japan = { id: 'japon', name: 'Japón', saved: 750, target: 3000, deadline: '2027-04-01' };
  const linked = { ...savings, kashGoalId: 'japon', kashSyncedAt: '2026-12-23T12:05:00Z' };

  async function newByValue(): Promise<void> {
    button('Nuevo objetivo').click();
    await settle();
    measureOption('Por un valor').click();
    await settle();
  }

  async function chooseJapan(): Promise<void> {
    document.querySelector<HTMLElement>('.p-dialog .p-select')!.click();
    await settle();
    document.querySelector<HTMLElement>('.p-select-option')!.click();
    await settle();
  }

  it('crea desde un ahorro de Kash proponiendo su nombre y su fecha, sin pedir la meta', async () => {
    await render([]);
    service.kashGoals.mockReturnValue(of({ status: 'ok', goals: [japan] }));
    await newByValue();
    await chooseJapan();

    expect(document.querySelector<HTMLInputElement>('#goal-title')!.value).toBe('Japón');
    expect(document.querySelector<HTMLInputElement>('#goal-date')!.value).toBe('01/04/2027');
    expect(document.querySelector('#goal-target')).toBeNull();
    expect(document.querySelector('.p-dialog')!.textContent).toContain('750 de 3000 €');

    await type('#goal-title', 'Viaje a Japón');
    await submit();
    expect(service.create).toHaveBeenCalledWith('acme', 'value', {
      title: 'Viaje a Japón', description: null, targetDate: '2027-04-01', kashGoalId: 'japon',
    });
  }, 15_000); // Pinta el diálogo y el desplegable enteros: con la máquina cargada pasa de 5 s.

  it('al vincular uno que ya existe conserva su título', async () => {
    await render([savings]);
    service.kashGoals.mockReturnValue(of({ status: 'ok', goals: [japan] }));
    byLabel('Editar Ahorrar').click();
    await settle();
    await chooseJapan();
    await submit();

    expect(service.update).toHaveBeenCalledWith('Ahorrar', { title: 'Ahorrar', description: null, targetDate: null, kashGoalId: 'japon' });
  });

  it('sin Kash el formulario es el de siempre, y si falla lo dice y deja seguir', async () => {
    await render([]);
    await newByValue();
    expect(document.querySelector('.p-dialog')!.textContent).not.toContain('Kash');
    expect(document.querySelector('#goal-target')).toBeTruthy();
    button('Cancelar').click();
    await settle();

    service.kashGoals.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await newByValue();
    expect(document.querySelector('.p-dialog')!.textContent).toContain('No se ha podido consultar Kash');
    expect(document.querySelector('#goal-target')).toBeTruthy();
  });

  it('la tarjeta vinculada dice de dónde viene, no deja cambiar el valor y se puede desvincular', async () => {
    await render([linked]);
    expect(el.querySelector('.goal')!.textContent).toContain('De Kash · actualizado el 23 dic');
    expect(el.querySelector('input[type="number"]')).toBeNull();

    byLabel('Editar Ahorrar').click();
    await settle();
    expect(document.querySelector('#goal-target')).toBeNull();
    expect(service.kashGoals).not.toHaveBeenCalled();
    await submit();
    expect(service.update).toHaveBeenCalledWith('Ahorrar', { title: 'Ahorrar', description: null, targetDate: null });

    goals = [savings];
    byLabel('Desvincular Ahorrar de Kash').click();
    await settle();
    expect(service.unlinkKash).toHaveBeenCalledWith('Ahorrar');
    expect(el.querySelector('input[type="number"]')).toBeTruthy();
  });

  it('si el ahorro ya no está en Kash, lo dice y conserva el valor', async () => {
    service.syncKash.mockReturnValue(of({ status: 'ok', missing: ['Ahorrar'] }));
    await render([linked]);
    expect(el.querySelector('.goal')!.textContent).toContain('Este ahorro ya no existe en Kash');
    expect(el.querySelector('.goal')!.textContent).toContain('25 %');
  });
});
