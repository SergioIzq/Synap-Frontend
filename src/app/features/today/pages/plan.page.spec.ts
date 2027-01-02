import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { DayPlan, nextDayIso, todayIso } from '../../../core/models';
import { PlanService } from '../../../core/services/api/plan.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AreasStore } from '../../areas/store/areas.store';
import { CalendarDto, ReserveBlockRequest } from '../../calendar/services/calendar.models';
import { CalendarService } from '../../calendar/services/calendar.service';
import { CalendarStore } from '../../calendar/store/calendar.store';
import { dayPlan, planCalendar, planEvent, planItem, planTask, reservedBlock, utc } from '../store/plan.testing';
import { TodayStore } from '../store/today.store';
import { PlanPage } from './plan.page';

/** planificar-mi-dia 2.5 y 2.6 (specs/planificacion-del-dia). */
describe('PlanPage', () => {
  let fixture: ComponentFixture<PlanPage>;
  let calendars: ReturnType<typeof signal<CalendarDto[]>>;
  let confirm: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.spyOn>;
  const service = { get: vi.fn() };
  const blocks = { listBlocks: vi.fn(), reserveBlock: vi.fn() };
  const notifications = { success: vi.fn(), error: vi.fn() };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()).startsWith(label));

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  async function render(plan: DayPlan): Promise<void> {
    service.get.mockReturnValue(of(plan));
    fixture = TestBed.createComponent(PlanPage);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    [...Object.values(service), ...Object.values(blocks), ...Object.values(notifications)].forEach((fn) => fn.mockReset());
    blocks.listBlocks.mockReturnValue(of([]));
    blocks.reserveBlock.mockImplementation((_: string, body: ReserveBlockRequest) => of(reservedBlock(body)));
    // jsdom no trae matchMedia y el desplegable de PrimeNG lo usa.
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    calendars = signal([planCalendar('trabajo')]);
    confirm = vi.fn();
    TestBed.configureTestingModule({
      imports: [PlanPage],
      providers: [
        provideRouter([]),
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: NotificationService, useValue: notifications },
        { provide: PlanService, useValue: service },
        { provide: CalendarService, useValue: blocks },
        { provide: CalendarStore, useValue: { calendars, error: signal(null), loadCalendars: vi.fn().mockResolvedValue(undefined) } },
        { provide: AreasStore, useValue: { roots: signal([{ id: 'montrel', name: 'Montrel' }]), ensureLoaded: vi.fn().mockResolvedValue(undefined), isWithin: (id: string | null, ancestor: string) => id === ancestor || (ancestor === 'montrel' && id === 'web') } },
        { provide: TodayStore, useValue: { area: signal('montrel') } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => fixture.destroy());

  /** habitos-con-hora 2.6. */
  it('muestra los hábitos en su hora, avisa si una tarea coincide y no los reserva', async () => {
    await render(dayPlan({
      items: [planItem('a', '18:30', '19:30'), planItem('b', '09:00', '10:00')],
      habits: [{ id: 'h1', name: 'Gimnasio', color: 'sky', startUtc: utc('18:00'), endUtc: utc('19:00') }],
    }));
    const rows = Array.from(el().querySelectorAll('.rows > li')).map((row) => row.textContent!.replace(/\s+/g, ' '));
    expect(rows[1]).toMatch(/18:00 – 19:00.*Gimnasio.*Hábito/);
    expect(rows[2]).toContain('Coincide con «Gimnasio»');

    button('Reservar 2 bloques')!.click();
    await settle();
    expect(blocks.reserveBlock.mock.calls.map(([id]) => id)).toEqual(['b', 'a']);
  });

  it('muestra eventos y tareas en orden de hora, distinguidos con texto', async () => {
    await render(dayPlan({
      items: [planItem('a', '09:00', '10:00', { durationAssumed: true }), planItem('b', '12:00', '12:45')],
      events: [planEvent('Reunión', '10:00', '12:00')],
      alreadyReserved: 1,
    }));
    const rows = Array.from(el().querySelectorAll('.rows > li')).map((row) => row.textContent!.replace(/\s+/g, ' '));
    expect(rows.length).toBe(3);
    expect(rows[0]).toContain('09:00 – 10:00');
    expect(rows[0]).toMatch(/Tarea a.*Tarea.*supuesta/);
    expect(rows[1]).toMatch(/10:00 – 12:00.*Reunión.*Evento/);
    expect(rows[2]).toContain('45 min');
    expect(rows[2]).not.toContain('supuesta');
    expect(el().querySelector('.rows a.title')!.getAttribute('href')).toBe('/app/tareas/a');
    expect(text()).toContain('1 tarea ya tiene tiempo reservado');
    expect(button('Reservar 2 bloques')).toBeDefined();
    expect(service.get.mock.calls[0][0].areaId).toBe('montrel');
  });

  /** bloques-por-ambito 2.8. */
  it('enseña los ratos reservados, con sus tareas detrás, y aceptar no los toca', async () => {
    await render(dayPlan({
      items: [planItem('a', '16:00', '17:00')],
      events: [
        planEvent('Universidad', '11:00', '12:00', { reservedAreaId: 'uni' }), planEvent('Montrel', '16:00', '18:00', { reservedAreaId: 'montrel' }),
      ],
    }));
    const rows = Array.from(el().querySelectorAll('.rows > li')).map((row) => row.textContent!.replace(/\s+/g, ' '));
    expect(rows[0]).toMatch(/11:00 – 12:00.*Universidad.*Rato reservado/);
    expect(rows[1]).toMatch(/16:00 – 18:00.*Montrel.*Rato reservado/);
    expect(rows[2]).toContain('Tarea a');
    expect(text()).not.toContain('Coincide');

    button('Reservar 1 bloque')!.click();
    await settle();
    expect(blocks.reserveBlock).toHaveBeenCalledExactlyOnceWith('a', expect.anything());
  });

  it('se abre en el día y el ámbito del enlace, y los selectores lo muestran', async () => {
    const id = '7a1f0c52-6f0e-4c55-9a3b-0d9f5f1c2e11';
    const tomorrow = nextDayIso(todayIso());
    vi.spyOn(TestBed.inject(ActivatedRoute).snapshot, 'queryParamMap', 'get').mockReturnValue(convertToParamMap({ dia: tomorrow, ambito: id }));
    (TestBed.inject(AreasStore).roots as unknown as ReturnType<typeof signal<unknown[]>>).set([{ id, name: 'Casa' }]);
    await render(dayPlan());
    expect(service.get.mock.calls[0][0]).toMatchObject({ date: tomorrow, areaId: id });
    expect(el().querySelector('#plan-area')!.closest('p-select')!.textContent).toContain('Casa');
    expect(el().querySelector('.settings [aria-pressed="true"]')!.textContent).toContain('Mañana');
  });

  it('lista aparte las que no caben, con su duración', async () => {
    await render(dayPlan({ unplaced: { items: [{ task: planTask('larga'), minutes: 240, durationAssumed: false }], total: 3 } }));
    expect(text()).toContain('Ninguna tarea cabe en este horario');
    expect(el().querySelector('.unplaced')!.textContent).toMatch(/Tarea larga\s*4 h/);
    expect(text()).toContain('Y 2 más');
    expect(button('Reservar')).toBeUndefined();
  });

  /** sesiones-pomodoro 2.9. */
  it('dice cuánto lleva hecho de lo estimado, también en las que no caben', async () => {
    const half = { focusedSeconds: 3000 };
    await render(dayPlan({
      items: [planItem('a', '09:00', '10:15', { ...half, task: planTask('a', { estimatedMinutes: 120 }) }), planItem('b', '11:00', '12:00', { ...half, durationAssumed: true })],
      unplaced: { items: [{ task: planTask('c', { estimatedMinutes: 120 }), minutes: 75, durationAssumed: false, ...half }], total: 1 },
    }));
    const rows = Array.from(el().querySelectorAll('.rows .task')).map((row) => row.textContent);
    expect(rows[0]).toContain('1 h 15 min');
    expect(rows[0]).toContain('llevas 50 min de 2 h');
    expect(rows[1]).not.toContain('llevas');
    expect(el().querySelector('.unplaced')!.textContent).toContain('llevas 50 min de 2 h');
  });

  it('sin candidatas lo dice', async () => {
    await render(dayPlan());
    expect(text()).toContain('No hay tareas que planificar para este día.');
  });

  it('sin calendario enseña el plan y enlaza a Configuración en lugar de aceptar', async () => {
    calendars.set([]);
    await render(dayPlan({ items: [planItem('a', '09:00', '10:00')], calendar: null }));
    expect(text()).toContain('Tarea a');
    expect(button('Reservar')).toBeUndefined();
    expect(el().querySelector('a[href="/app/settings"]')).not.toBeNull();
  });

  it('avisa si el calendario no se sincroniza', async () => {
    await render(dayPlan({ calendar: { lastSyncedAt: utc('08:00'), isStale: true, needsReconnect: true } }));
    expect(text()).toContain('El calendario no se sincroniza desde el');
    expect(text()).toContain('vuelve a conectarlo');
  });

  it('cambiar una tarea en el diálogo avisa de la coincidencia', async () => {
    await render(dayPlan({ items: [planItem('a', '10:00', '11:00'), planItem('b', '11:00', '12:00')] }));
    button('Cambiar en el plan: Tarea a')!.click();
    await settle();
    const time = document.querySelector<HTMLInputElement>('#plan-time')!;
    time.value = '10:30';
    time.dispatchEvent(new Event('input'));
    await settle();
    document.querySelector<HTMLButtonElement>('.p-dialog button[type="submit"]')!.click();
    await settle();
    expect(text()).toContain('10:30 – 11:30');
    expect(text()).toContain('Coincide con «Tarea b»');
    expect(el().querySelector('[role="status"].sr')!.textContent).toContain('Coincide con');
    expect(blocks.reserveBlock).not.toHaveBeenCalled();
  });

  it('recalcular con cambios pide confirmación, y cancelarla los conserva', async () => {
    await render(dayPlan({ items: [planItem('a', '09:00', '10:00'), planItem('b', '10:00', '11:00')] }));
    button('Quitar del plan: Tarea a')!.click();
    await settle();
    button('Volver a calcular')!.click();
    await settle();
    (confirm.mock.calls[0][0] as Confirmation).reject!();
    await settle();
    expect(service.get).toHaveBeenCalledTimes(1);
    expect(button('Reservar 1 bloque')).toBeDefined();

    const from = el().querySelector<HTMLInputElement>('[aria-label="Empiezo a las"]')!;
    from.dispatchEvent(new Event('focus'));
    from.value = '08:00';
    from.dispatchEvent(new Event('input'));
    from.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab' }));
    from.dispatchEvent(new Event('blur'));
    await settle();
    (confirm.mock.calls[1][0] as Confirmation).reject!();
    await settle();
    expect(from.value).toBe('09:00');

    button('Volver a calcular')!.click();
    await settle();
    (confirm.mock.calls[2][0] as Confirmation).accept!();
    await settle();
    expect(service.get).toHaveBeenCalledTimes(2);
    expect(button('Reservar 2 bloques')).toBeDefined();
  });

  it('aceptar avisa y vuelve a «Hoy»', async () => {
    await render(dayPlan({ items: [planItem('a', '09:00', '10:00'), planItem('b', '10:00', '11:00')] }));
    button('Reservar 2 bloques')!.click();
    await settle();
    expect(blocks.reserveBlock).toHaveBeenCalledTimes(2);
    expect(notifications.success).toHaveBeenCalledWith('Plan reservado', '2 bloques en tu calendario');
    expect(navigate).toHaveBeenCalledWith('/app/hoy');
  });

  it('si falla una se queda en la página con el motivo y deja reintentar solo esa', async () => {
    blocks.reserveBlock.mockImplementation((id: string, body: ReserveBlockRequest) =>
      id === 'b'
        ? throwError(() => new HttpErrorResponse({ status: 400, error: { error: { message: 'Ese calendario es de solo lectura.' } } }))
        : of(reservedBlock(body)),
    );
    await render(dayPlan({ items: [planItem('a', '09:00', '10:00'), planItem('b', '10:00', '11:00')] }));
    button('Reservar 2 bloques')!.click();
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(text()).toContain('Reservada');
    expect(text()).toContain('No se ha reservado: Ese calendario es de solo lectura.');
    expect(button('Reintentar 1 bloque')).toBeDefined();
    expect(button('Cambiar en el plan: Tarea a')).toBeUndefined();
    expect(button('Cambiar en el plan: Tarea b')).toBeDefined();
  });
});
