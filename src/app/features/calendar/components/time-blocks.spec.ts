import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { AreasStore } from '../../areas/store/areas.store';
import { CalendarDto, CalendarEventDto, TimeBlock } from '../services/calendar.models';
import { CalendarService } from '../services/calendar.service';
import { TimeBlockActions } from '../services/time-block-actions.service';
import { durationOptions, nextHalfHour, overlapping, proposedCalendar, rememberCalendar, toRange } from '../services/time-blocks';
import { HabitService } from '../../../core/services/api/habit.service';
import { PlanService } from '../../../core/services/api/plan.service';
import { CalendarStore } from '../store/calendar.store';
import { ReservedTimeComponent } from './reserved-time.component';

const calendar = (id: string, over: Partial<CalendarDto> = {}): CalendarDto => ({
  id, name: id, color: '#3b82f6', areaId: null, enabled: true, lastSyncedAt: null, ...over,
});

const event = (title: string, start: string, end: string, over: Partial<CalendarEventDto> = {}): CalendarEventDto => ({
  id: title, calendarId: 'personal', title, start, end, allDay: false, date: null, location: null, description: null,
  recurring: false, color: '#3b82f6', areaId: null, areaName: null, ...over,
});

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

const block = (id: string, startsIn: number, over: Partial<TimeBlock> = {}): TimeBlock => ({
  eventId: id, calendarId: 'personal', calendarName: 'Personal', color: '#3b82f6', start: inHours(startsIn), end: inHours(startsIn + 1),
  allDay: false, recurring: false, movable: startsIn > -1, ...over,
});

const rejected = (message: string) =>
  throwError(() => new HttpErrorResponse({ status: 400, error: { isSuccess: false, error: { message } } }));

/** bloques-de-tiempo 2.1 a 2.3 (specs/bloques-de-tiempo «Tiempo reservado en el detalle de la tarea»). */
describe('Bloques de tiempo', () => {
  beforeEach(() => localStorage.clear());

  describe('lo que se propone', () => {
    it('la siguiente media hora en punto, también al cambiar de día', () => {
      expect(nextHalfHour(new Date(2027, 0, 14, 9, 10))).toEqual({ day: '2027-01-14', time: '09:30' });
      expect(nextHalfHour(new Date(2027, 0, 14, 9, 30))).toEqual({ day: '2027-01-14', time: '10:00' });
      expect(nextHalfHour(new Date(2027, 0, 14, 23, 45))).toEqual({ day: '2027-01-15', time: '00:00' });
    });

    it('el calendario del ámbito, si no el último usado y si no el primero', () => {
      const calendars = [calendar('personal'), calendar('gimnasio'), calendar('trabajo', { areaId: 'montrel' })];
      expect(proposedCalendar(calendars, 'montrel')).toBe('trabajo');
      expect(proposedCalendar(calendars, 'otro')).toBe('personal');
      rememberCalendar('gimnasio');
      expect(proposedCalendar(calendars, 'otro')).toBe('gimnasio');
      expect(proposedCalendar(calendars, 'montrel')).toBe('trabajo');
      expect(proposedCalendar([], undefined)).toBeNull();
    });

    it('añade al selector la duración que ya tenga el bloque', () => {
      expect(durationOptions(60).map((o) => o.label)).toEqual(['15 min', '30 min', '45 min', '1 h', '1 h 30 min', '2 h', '3 h', '4 h']);
      expect(durationOptions(75).map((o) => o.value)).toContain(75);
    });

    it('no hay rato sin día u hora', () => {
      expect(toRange('', '10:00', 60)).toBeNull();
      expect(toRange('2027-01-14', '', 60)).toBeNull();
      expect(toRange('2027-01-14', '10:00', 90)).toEqual({ start: new Date(2027, 0, 14, 10), end: new Date(2027, 0, 14, 11, 30) });
    });
  });

  it('coincide solo con eventos con hora que se solapan, sin contar el propio bloque', () => {
    const range = { start: new Date('2027-01-14T10:00:00Z'), end: new Date('2027-01-14T11:00:00Z') };
    const own = { eventId: 'b1', taskId: 't', taskDone: false, movable: true };
    const events = [
      event('Reunión', '2027-01-14T10:30:00Z', '2027-01-14T12:00:00Z'),
      event('Justo antes', '2027-01-14T09:00:00Z', '2027-01-14T10:00:00Z'),
      event('Justo después', '2027-01-14T11:00:00Z', '2027-01-14T12:00:00Z'),
      event('Festivo', '2027-01-14T00:00:00Z', '2027-01-15T00:00:00Z', { allDay: true }),
      event('Este bloque', '2027-01-14T10:00:00Z', '2027-01-14T11:00:00Z', { block: own }),
    ];
    const titles = (movingId: string | null) => overlapping(events, range, movingId).map((e) => e.title);
    expect(titles('b1')).toEqual(['Reunión']);
    expect(titles(null)).toEqual(['Reunión', 'Este bloque']);
  });

  describe('ReservedTimeComponent', () => {
    let fixture: ComponentFixture<ReservedTimeComponent>;
    let calendars: ReturnType<typeof signal<CalendarDto[]>>;
    let confirm: ReturnType<typeof vi.fn>;
    const service = { listBlocks: vi.fn(), listAreaBlocks: vi.fn(), reserveAreaBlock: vi.fn(), listEvents: vi.fn(), reserveBlock: vi.fn(), moveBlock: vi.fn(), removeBlock: vi.fn() };
    const plan = { firstSlot: vi.fn() };

    const text = () => (fixture.nativeElement as HTMLElement).textContent!;
    const button = (label: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()).startsWith(label));
    const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const time = () => document.querySelector<HTMLInputElement>('#block-time')!;

    async function settle(ms = 0): Promise<void> {
      for (let i = 0; i < 3; i++) {
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, ms));
        await fixture.whenStable();
      }
      fixture.detectChanges();
    }

    async function render(blocks: TimeBlock[], done = false, estimatedMinutes: number | null = null): Promise<void> {
      service.listBlocks.mockReturnValue(of(blocks));
      fixture = TestBed.createComponent(ReservedTimeComponent);
      fixture.componentRef.setInput('taskId', 'demo');
      fixture.componentRef.setInput('title', 'Preparar la demo');
      fixture.componentRef.setInput('areaId', 'proyecto');
      fixture.componentRef.setInput('closed', done);
      fixture.componentRef.setInput('estimatedMinutes', estimatedMinutes);
      await settle();
    }

    beforeEach(() => {
      Object.values(service).forEach((fn) => fn.mockReset());
      service.listEvents.mockReturnValue(of({ isSuccess: true, value: { events: [] } }));
      plan.firstSlot.mockReset().mockReturnValue(throwError(() => new Error('sin búsqueda')));
      // jsdom no trae matchMedia y el desplegable de PrimeNG lo usa.
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
      calendars = signal([calendar('personal'), calendar('trabajo', { areaId: 'montrel' }), calendar('apagado', { enabled: false })]);
      confirm = vi.fn();
      TestBed.configureTestingModule({
        imports: [ReservedTimeComponent],
        providers: [
          provideRouter([]),
          MessageService,
          { provide: ConfirmationService, useValue: { confirm } },
          { provide: CalendarService, useValue: service },
          { provide: PlanService, useValue: plan },
          { provide: HabitService, useValue: { occurrences: () => of([]) } },
          { provide: CalendarStore, useValue: { calendars, error: signal(null), loadCalendars: vi.fn().mockResolvedValue(undefined) } },
          { provide: AreasStore, useValue: { rootIdOf: () => 'montrel', ensureLoaded: async () => undefined, isWithin: () => false } },
        ],
      });
    });

    afterEach(() => fixture.destroy());

    it('reserva una hora en el calendario del ámbito sin tocar nada y relee los bloques', async () => {
      await render([]);
      service.reserveBlock.mockReturnValue(of(block('b1', 2)));
      button('Reservar tiempo')!.click();
      await settle();
      service.listBlocks.mockReturnValue(of([block('b1', 2)]));
      submit().click();
      await settle();

      const [taskId, body] = service.reserveBlock.mock.calls[0];
      expect(taskId).toBe('demo');
      expect(body.calendarId).toBe('trabajo');
      expect(Date.parse(body.endUtc) - Date.parse(body.startUtc)).toBe(3_600_000);
      expect(Date.parse(body.startUtc)).toBeGreaterThan(Date.now());
      expect(fixture.nativeElement.querySelectorAll('li').length).toBe(1);
      expect(localStorage.getItem('time_block_calendar')).toBe('trabajo');
    }, 15_000);

    it('propone la duración estimada de la tarea', async () => {
      await render([], false, 45);
      service.reserveBlock.mockReturnValue(of(block('b1', 2)));
      button('Reservar tiempo')!.click();
      await settle();
      submit().click();
      await settle();

      const [, body] = service.reserveBlock.mock.calls[0];
      expect(Date.parse(body.endUtc) - Date.parse(body.startUtc)).toBe(45 * 60_000);
    });

    it('si falla sigue abierto con lo elegido y el error, y al reintentar repite el mismo id', async () => {
      await render([]);
      service.reserveBlock.mockReturnValue(rejected('No se pudo contactar con tu calendario.'));
      button('Reservar tiempo')!.click();
      await settle();
      time().value = '23:15';
      time().dispatchEvent(new Event('input'));
      await settle();
      submit().click();
      await settle();

      expect(document.querySelector('p-dialog [role="alert"], .p-dialog [role="alert"]')!.textContent).toContain('No se pudo contactar');
      expect(time().value).toBe('23:15');

      submit().click();
      await settle();
      expect(service.reserveBlock.mock.calls[1]).toEqual(service.reserveBlock.mock.calls[0]);
    });

    it('avisa de lo que coincide y deja reservar igualmente', async () => {
      await render([]);
      service.listEvents.mockReturnValue(of({ isSuccess: true, value: { events: [event('Reunión de equipo', inHours(-1), inHours(30))] } }));
      button('Reservar tiempo')!.click();
      await settle(120);

      expect(document.querySelector('.overlap')!.textContent).toContain('Coincide con «Reunión de equipo»');
      expect(submit().disabled).toBe(false);
    });

    it('mover parte de la hora y la duración del bloque, y si cambió fuera relee sin cerrarse', async () => {
      const long = block('b1', 5, { end: inHours(6.25) });
      await render([long]);
      service.moveBlock.mockReturnValue(rejected('El bloque ha cambiado en tu calendario.'));
      button('Mover')!.click();
      await settle();
      submit().click();
      await settle();

      const [id, start, end] = service.moveBlock.mock.calls[0] as [string, Date, Date];
      expect(id).toBe('b1');
      expect(end.getTime() - start.getTime()).toBe(75 * 60_000);
      expect(service.listBlocks).toHaveBeenCalledTimes(2);
      expect(document.querySelector('.p-dialog [role="alert"]')!.textContent).toContain('ha cambiado');
    });

    it('quitar pide confirmación diciendo que se borra del calendario', async () => {
      await render([block('b1', 2)]);
      service.removeBlock.mockReturnValue(of(undefined));
      button('Quitar')!.click();
      const asked = confirm.mock.calls[0][0] as Confirmation;
      expect(asked.message).toContain('se borrará de tu calendario');
      expect(service.removeBlock).not.toHaveBeenCalled();

      service.listBlocks.mockReturnValue(of([]));
      asked.accept!();
      await settle();
      expect(service.removeBlock).toHaveBeenCalledWith('b1');
      expect(text()).toContain('Ninguno para esta tarea');
    });

    it('atenúa los pasados, y uno que se repite no se mueve ni se quita', async () => {
      await render([block('viejo', -5), block('semanal', 3, { recurring: true, movable: false })]);
      const [past, weekly] = Array.from(fixture.nativeElement.querySelectorAll('li')) as HTMLElement[];
      expect(past.classList).toContain('past');
      expect(past.textContent).toContain('ya pasado');
      expect(past.querySelectorAll('button').length).toBe(1);
      expect(weekly.textContent).toContain('cámbialo en tu calendario');
      expect(weekly.querySelectorAll('button').length).toBe(0);
    });

    it('en una tarea hecha se ven los bloques sin «Reservar tiempo»', async () => {
      await render([block('b1', 2)], true);
      expect(fixture.nativeElement.querySelectorAll('li').length).toBe(1);
      expect(button('Reservar tiempo')).toBeUndefined();
    });

    it('sin calendario activo enlaza a Configuración', async () => {
      calendars.set([]);
      await render([]);
      expect(text()).toContain('conecta o activa un calendario');
      expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toBe('/app/settings');
      expect(button('Reservar tiempo')).toBeUndefined();
    });

    /** bloques-por-ambito 2.4. */
    describe('de un elemento', () => {
      const changed = vi.fn();
      async function renderArea(blocks: TimeBlock[] | null, closed = false): Promise<void> {
        changed.mockReset();
        service.listAreaBlocks.mockReturnValue(blocks ? of(blocks) : rejected('No se han podido leer.'));
        fixture = TestBed.createComponent(ReservedTimeComponent);
        fixture.componentRef.setInput('areaId', 'uni');
        fixture.componentRef.setInput('title', 'Universidad');
        fixture.componentRef.setInput('closed', closed);
        fixture.componentInstance.changed.subscribe(changed);
        await settle();
      }

      it('reserva una hora sin tocar nada, lo enseña y avisa a la página', async () => {
        await renderArea([]);
        expect(text()).toContain('Ninguno para este elemento');
        service.reserveAreaBlock.mockReturnValue(of(block('b1', 2)));
        button('Reservar tiempo')!.click();
        await settle();
        service.listAreaBlocks.mockReturnValue(of([block('b1', 2)]));
        submit().click();
        await settle();
        const [areaId, body] = service.reserveAreaBlock.mock.calls[0];
        expect([areaId, body.calendarId]).toEqual(['uni', 'trabajo']);
        expect(Date.parse(body.endUtc) - Date.parse(body.startUtc)).toBe(3_600_000);
        expect(fixture.nativeElement.querySelectorAll('li').length).toBe(1);
        expect(changed).toHaveBeenCalledOnce();
        expect(service.listBlocks).not.toHaveBeenCalled();
      });

      it('archivado se ve, se mueve y se quita, pero no se reserva', async () => {
        await renderArea([block('viejo', -5), block('b1', 24)], true);
        expect(fixture.nativeElement.querySelector('li').classList).toContain('past');
        expect(button('Mover')).toBeDefined();
        expect(button('Reservar tiempo')).toBeUndefined();
        button('Quitar')!.click();
        expect((confirm.mock.calls[0][0] as Confirmation).message).toContain('El elemento y sus tareas no cambian');
      });

      it('sin calendario enlaza a Configuración, y si no se puede leer lo dice', async () => {
        calendars.set([]);
        await renderArea([]);
        expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toBe('/app/settings');
        fixture.destroy();
        await renderArea(null);
        expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('No se han podido leer');
      });

      it('al borrarlo avisa de los ratos que no han terminado', async () => {
        await renderArea([block('viejo', -5), block('b1', 24)]);
        expect(await TestBed.inject(TimeBlockActions).deleteAreaWarning('uni')).toContain('seguirá en tu calendario');
        service.listAreaBlocks.mockReturnValue(of([block('viejo', -5)]));
        expect(await TestBed.inject(TimeBlockActions).deleteAreaWarning('uni')).toBe('');
      });
    });

    it('al borrar la tarea avisa solo de los bloques que no han terminado', async () => {
      await render([]);
      const actions = TestBed.inject(TimeBlockActions);
      service.listBlocks.mockReturnValue(of([block('viejo', -5)]));
      expect(await actions.deleteTaskWarning('demo')).toBe('');
      service.listBlocks.mockReturnValue(of([block('viejo', -5), block('b1', 1)]));
      expect(await actions.deleteTaskWarning('demo')).toContain('seguirá en tu calendario');
      service.listBlocks.mockReturnValue(of([block('b1', 1), block('b2', 3)]));
      expect(await actions.deleteTaskWarning('demo')).toContain('Los 2 ratos');
      service.listBlocks.mockReturnValue(rejected('x'));
      expect(await actions.deleteTaskWarning('demo')).toBe('');
    });
  });
});
