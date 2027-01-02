import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { FirstSlot, HabitOccurrence, SlotRequest, todayIso } from '../../../core/models';
import { HabitService } from '../../../core/services/api/habit.service';
import { PlanService } from '../../../core/services/api/plan.service';
import { DEFAULT_HOURS, saveHours } from '../../../core/utils/plan-preferences';
import { AreasStore } from '../../areas/store/areas.store';
import { CalendarEventDto } from '../services/calendar.models';
import { CalendarService } from '../services/calendar.service';
import { nextHalfHour } from '../services/time-blocks';
import { CalendarStore } from '../store/calendar.store';
import { ReservedTask, TimeBlockDialogComponent } from './time-block-dialog.component';

/** Jueves 14 de enero de 2027, en hora local. */
const at = (hour: number, minute = 0, day = 14) => new Date(2027, 0, day, hour, minute);
/** Como lo manda la API: UTC sin zona. */
const slot = (start: Date, minutes = 60, afterDueDate = false): FirstSlot => ({
  slot: {
    startUtc: start.toISOString().slice(0, 19),
    endUtc: new Date(start.getTime() + minutes * 60_000).toISOString().slice(0, 19),
    afterDueDate,
  },
  calendar: null,
});
const event = (title: string, start: Date, end: Date) =>
  ({ id: title, title, start: start.toISOString(), end: end.toISOString(), allDay: false }) as CalendarEventDto;
const task: ReservedTask = { id: 't1', title: 'Preparar la demo', areaId: 'web', estimatedMinutes: 60, dueDate: '2027-01-14' };

/** planificar-al-crear-tarea 2.3 a 2.6 (specs/bloques-de-tiempo). */
describe('TimeBlockDialogComponent', () => {
  let fixture: ComponentFixture<TimeBlockDialogComponent>;
  let dialog: TimeBlockDialogComponent;
  let events: CalendarEventDto[];
  const service = { listEvents: vi.fn(), reserveBlock: vi.fn(), reserveAreaBlock: vi.fn(), moveBlock: vi.fn() };
  const firstSlot = vi.fn();
  const occurrences = vi.fn();

  const text = () => document.querySelector('.p-dialog')!.textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('.p-dialog button')).find((b) => b.textContent!.trim().startsWith(label));
  const form = () => [dialog['day'](), dialog['time']()];

  /** Más que la espera antes de mirar si coincide. */
  async function settle(ms = 300): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, ms));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Abre con el primer hueco a las 10:00 y, desde el final de otra actividad, el que se indique. */
  async function openAt10(next: FirstSlot | null, ...busy: CalendarEventDto[]): Promise<void> {
    firstSlot.mockImplementation((request: SlotRequest) =>
      request.after ? (next ? of(next) : throwError(() => new Error('x'))) : of(slot(at(10))));
    events = busy;
    dialog.openReserve(task);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    events = [];
    Object.values(service).forEach((fn) => fn.mockReset());
    service.listEvents.mockImplementation(() => of({ isSuccess: true, value: { events } }));
    service.reserveBlock.mockReturnValue(of({ start: at(10).toISOString() }));
    service.reserveAreaBlock.mockReturnValue(of({ start: at(10).toISOString() }));
    service.moveBlock.mockReturnValue(of({ start: at(10).toISOString() }));
    firstSlot.mockReset().mockReturnValue(of(slot(at(10))));
    occurrences.mockReset().mockReturnValue(of([]));
    TestBed.configureTestingModule({
      imports: [TimeBlockDialogComponent],
      providers: [
        MessageService,
        { provide: CalendarService, useValue: service },
        { provide: PlanService, useValue: { firstSlot } },
        { provide: HabitService, useValue: { occurrences } },
        { provide: CalendarStore, useValue: { calendars: signal([
          { id: 'personal', name: 'Personal', enabled: true, areaId: null }, { id: 'clases', name: 'Clases', enabled: true, areaId: 'uni' },
        ]) } },
        {
          provide: AreasStore,
          useValue: {
            rootIdOf: (id: string | null) => (id === 'web' ? 'montrel' : (id ?? undefined)), ensureLoaded: async () => undefined,
            options: signal([{ id: 'uni', name: 'Universidad', pathLabel: 'Universidad', color: null, icon: null, depth: 0 }]),
            isWithin: (id: string | null, ancestor: string) => id === ancestor || (ancestor === 'montrel' && id === 'web'),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TimeBlockDialogComponent);
    dialog = fixture.componentInstance;
  });

  afterEach(() => fixture.destroy());

  describe('el hueco propuesto', () => {
    it('es el primero libre, con el horario de «Planificar»', async () => {
      const hours = { ...DEFAULT_HOURS, from: '08:00', to: '15:00', hasBreak: false };
      saveHours(hours);
      dialog.openReserve(task);
      await settle();

      expect(firstSlot).toHaveBeenCalledWith({ minutes: 60, hours, weekends: false, dueDate: '2027-01-14', areaId: 'web' });
      expect(form()).toEqual(['2027-01-14', '10:00']);
      expect(text()).toContain('de 08:00 a 15:00.');
    });

    it('si no se puede buscar es la siguiente media hora', async () => {
      firstSlot.mockReturnValue(throwError(() => new Error('x')));
      const { day, time } = nextHalfHour(new Date());
      dialog.openReserve(task);
      await settle();
      expect(form()).toEqual([day, time]);
      expect(button('Reservar')!.disabled).toBe(false);
    });

    it('si llega tarde no pisa la hora elegida a mano', async () => {
      const late = new Subject<FirstSlot>();
      firstSlot.mockReturnValue(late);
      dialog.openReserve(task);
      await settle();
      expect(text()).toContain('Buscando el primer hueco');
      dialog['edit'](dialog['time'], '21:00');
      late.next(slot(at(10)));
      await settle();

      expect(form()).toEqual([todayIso(), '21:00']);
      expect(document.querySelector('.overlap')).toBeNull();
      expect(button('Reservar')!.disabled).toBe(false);
    });

    it('al incluir fines de semana busca otra vez y lo recuerda; con la hora elegida no la cambia', async () => {
      firstSlot.mockImplementation(({ weekends }: SlotRequest) => of(slot(weekends ? at(9, 0, 16) : at(9, 0, 18))));
      dialog.openReserve({ ...task, dueDate: null });
      await settle();
      expect(form()[0]).toBe('2027-01-18');
      document.querySelector<HTMLInputElement>('.weekends input')!.click();
      await settle();
      expect(form()[0]).toBe('2027-01-16');

      dialog.openReserve(task);
      expect(firstSlot).toHaveBeenLastCalledWith(expect.objectContaining({ weekends: true }));
      dialog['edit'](dialog['time'], '12:00');
      dialog['setWeekends'](false);
      await settle();
      expect(form()).toEqual(['2027-01-16', '12:00']);
    });

    it('dice desde cuándo no se sincroniza el calendario', async () => {
      firstSlot.mockReturnValue(of({ ...slot(at(10)), calendar: { lastSyncedAt: null, isStale: true, needsReconnect: true } }));
      dialog.openReserve(task);
      await settle();
      expect(text()).toContain('El calendario no se sincroniza');
    });
  });

  describe('cuando coincide', () => {
    const report = event('Informe', at(10), at(11));

    it('dice con qué y a qué hora, y mover cambia la hora sin reservar', async () => {
      await openAt10(slot(at(11)), report);
      expect(text()).toContain('Coincide con «Informe» (10:00 a 11:00)');

      events = [];
      button('Mover a las 11:00')!.click();
      await settle();

      expect(form()).toEqual(['2027-01-14', '11:00']);
      expect(text()).not.toContain('Coincide');
      expect(service.reserveBlock).not.toHaveBeenCalled();
    });

    it('se puede reservar igualmente', async () => {
      await openAt10(slot(at(11)), report);
      button('Reservar igualmente')!.click();
      await settle();
      expect(service.reserveBlock).toHaveBeenCalledWith('t1', expect.objectContaining({ startUtc: at(10).toISOString(), endUtc: at(11).toISOString() }));
      expect(dialog['visible']()).toBe(false);
    });

    it('busca desde que termina la última', async () => {
      await openAt10(slot(at(12, 30)), report, event('Reunión', at(10, 30), at(12, 30)));
      expect(text()).toContain('y 1 más');
      expect((firstSlot.mock.lastCall![0] as SlotRequest).after).toEqual(at(12, 30));
      expect(button('Mover a las 12:30')).toBeDefined();
    });

    it('si el hueco es otro día lo dice, y también que se pasa de la fecha límite', async () => {
      await openAt10(slot(at(9, 0, 15), 60, true), report);
      expect(button('Mover al vie, 15 ene, 09:00')).toBeDefined();
      expect(text()).toContain('posterior a su fecha límite');
    });

    it('sin otro hueco solo queda seguir igualmente', async () => {
      await openAt10(null, report);
      expect(text()).toContain('Coincide con «Informe»');
      expect(button('Mover')).toBeUndefined();
      expect(button('Reservar igualmente')!.disabled).toBe(false);
    });

    it('también al mover un bloque, que no cuenta como ocupado', async () => {
      firstSlot.mockReturnValue(of(slot(at(9, 0, 15))));
      events = [report];
      dialog.openMove(
        { eventId: 'b1', calendarName: 'Personal', start: at(10).toISOString(), end: at(11).toISOString() }, 'Demo', Promise.resolve({ dueDate: '2027-01-14', areaId: 'web' }));
      await settle();

      expect(firstSlot).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ignoreEventId: 'b1', after: at(11) }));
      expect(text()).toContain('posterior a su fecha límite');
      button('Mover igualmente')!.click();
      await settle();
      expect(service.moveBlock).toHaveBeenCalledWith('b1', at(10), at(11));
    });
  });

  describe('al pulsar «Reservar»', () => {
    it('si ha entrado una actividad nueva la enseña y no reserva', async () => {
      await openAt10(slot(at(11)));
      events = [event('Reunión', at(10), at(11))];
      button('Reservar')!.click();
      await settle();

      expect(service.reserveBlock).not.toHaveBeenCalled();
      expect(text()).toContain('Coincide con «Reunión»');
      expect(button('Mover a las 11:00')).toBeDefined();

      button('Reservar igualmente')!.click();
      await settle();
      expect(service.reserveBlock).toHaveBeenCalledOnce();
    });

    it('si la comprobación falla, reserva', async () => {
      await openAt10(null);
      service.listEvents.mockReturnValue(throwError(() => new Error('x')));
      button('Reservar')!.click();
      await settle();
      expect(service.reserveBlock).toHaveBeenCalledOnce();
    });

    it('si la comprobación no responde, reserva', async () => {
      await openAt10(null);
      service.listEvents.mockReturnValue(NEVER);
      vi.useFakeTimers();
      try {
        const saved = dialog['save']();
        await vi.advanceTimersByTimeAsync(6_100);
        await saved;
      } finally {
        vi.useRealTimers();
      }
      expect(service.reserveBlock).toHaveBeenCalledOnce();
    });

    it('si se cierra mientras comprueba, no reserva', async () => {
      await openAt10(null);
      const check = new Subject<unknown>();
      service.listEvents.mockReturnValue(check);
      const saved = dialog['save']();
      dialog['visible'].set(false);
      check.next({ isSuccess: true, value: { events: [] } });
      await saved;
      expect(service.reserveBlock).not.toHaveBeenCalled();
    });
  });

  /** habitos-con-hora 2.7. */
  describe('con un hábito a esa hora', () => {
    const gym: HabitOccurrence = { habitId: 'gym', name: 'Gimnasio', icon: null, color: null, day: '2027-01-14', startTime: '09:30', durationMinutes: 60, done: false, canMark: true };

    it('avisa y ofrece moverlo a cuando termine', async () => {
      occurrences.mockReturnValue(of([gym]));
      await openAt10(slot(at(10, 30)));
      expect(occurrences).toHaveBeenCalledWith('2027-01-14', '2027-01-14');
      expect(text()).toContain('Coincide con «Gimnasio» (09:30 a 10:30)');
      expect(firstSlot).toHaveBeenLastCalledWith(expect.objectContaining({ after: at(10, 30) }));
      button('Mover a las 10:30')!.click();
      await settle();
      expect(form()).toEqual(['2027-01-14', '10:30']);
      expect(document.querySelector('.overlap')).toBeNull();
    });

    it('también se mira al confirmar', async () => {
      await openAt10(null);
      occurrences.mockReturnValue(of([gym]));
      button('Reservar')!.click();
      await settle();
      expect(service.reserveBlock).not.toHaveBeenCalled();
      expect(text()).toContain('«Gimnasio»');
    });

    it('cumplido o sin hora no cuenta, y si no se pueden leer avisa solo de los eventos', async () => {
      occurrences.mockReturnValue(of([{ ...gym, done: true }, { ...gym, startTime: null, durationMinutes: null }]));
      await openAt10(null);
      expect(document.querySelector('.overlap')).toBeNull();

      occurrences.mockReturnValue(throwError(() => new Error('x')));
      await openAt10(null, event('Reunión', at(10), at(11)));
      expect(text()).toContain('Coincide con «Reunión»');
    });
  });

  /** bloques-por-ambito 2.2. */
  describe('para un elemento', () => {
    it('desde su página reserva una hora en el calendario de su ámbito, sin buscar en ratos ajenos', async () => {
      dialog.openReserveArea({ id: 'uni', name: 'Universidad' });
      await settle();
      expect(text()).toContain('Universidad');
      expect(document.querySelector('.p-dialog app-area-picker')).toBeNull();
      expect(firstSlot.mock.calls[0][0].areaId).toBeUndefined();

      button('Reservar')!.click();
      await settle();
      expect(service.reserveAreaBlock).toHaveBeenCalledWith('uni', expect.objectContaining({
        calendarId: 'clases', startUtc: at(10).toISOString(), endUtc: at(11).toISOString(),
      }));
      expect(service.reserveBlock).not.toHaveBeenCalled();
      expect(dialog['visible']()).toBe(false);
    });

    it('sin elemento no se puede reservar; al elegirlo, el calendario lo sigue salvo que se haya elegido otro', async () => {
      dialog.openReserveArea({ id: null });
      await settle();
      expect(document.querySelector('.p-dialog app-area-picker')).not.toBeNull();
      expect(button('Reservar')!.disabled).toBe(true);
      expect(dialog['calendarId']()).toBe('personal');

      dialog['chooseArea']('uni');
      await settle();
      expect(button('Reservar')!.disabled).toBe(false);
      expect(dialog['calendarId']()).toBe('clases');

      dialog['chooseCalendar']('personal');
      dialog['chooseArea']('uni');
      expect(dialog['calendarId']()).toBe('personal');
    });

    it('si falla sigue abierto con el error y repite el mismo id', async () => {
      service.reserveAreaBlock.mockReturnValue(throwError(() => new Error('x')));
      dialog.openReserveArea({ id: 'uni', name: 'Universidad' });
      await settle();
      button('Reservar')!.click();
      await settle();
      expect(document.querySelector('.p-dialog [role=alert]')!.textContent).toContain('No se pudo contactar');
      button('Reservar')!.click();
      await settle();
      expect(service.reserveAreaBlock.mock.calls[1]).toEqual(service.reserveAreaBlock.mock.calls[0]);
    });
  });

  /** bloques-por-ambito 2.3. */
  describe('los ratos de su ámbito', () => {
    const reserved = (areaId: string, over = {}) =>
      ({ ...event(`Rato de ${areaId}`, at(9), at(12)), areaBlock: { eventId: `r-${areaId}`, areaId, archived: false, movable: true, ...over } }) as CalendarEventDto;

    it('no son una coincidencia si son de su elemento o de un ancestro, tampoco al confirmar', async () => {
      await openAt10(null, reserved('web'), reserved('montrel'));
      expect(document.querySelector('.overlap')).toBeNull();
      button('Reservar')!.click();
      await settle();
      expect(service.reserveBlock).toHaveBeenCalledOnce();
    });

    it('sí lo son los de otro ámbito, al abrir y al confirmar, y los de uno archivado', async () => {
      await openAt10(null, reserved('uni'), reserved('montrel'));
      expect(text()).toContain('Coincide con «Rato de uni» (09:00 a 12:00).');

      await openAt10(null);
      events = [reserved('uni')];
      button('Reservar')!.click();
      await settle();
      expect(service.reserveBlock).not.toHaveBeenCalled();
      expect(text()).toContain('«Rato de uni»');

      await openAt10(null, reserved('web', { archived: true }));
      expect(text()).toContain('«Rato de web»');
    });

    it('al mover el bloque de una tarea tampoco; al mover un rato cuentan los demás, pero no él', async () => {
      const block = { eventId: 'r-montrel', calendarName: 'Personal', start: at(10).toISOString(), end: at(11).toISOString() };
      events = [reserved('montrel')];
      dialog.openMove({ ...block, eventId: 'b1' }, 'Demo', Promise.resolve({ dueDate: null, areaId: 'web' }));
      await settle();
      expect(document.querySelector('.overlap')).toBeNull();

      events = [reserved('montrel'), reserved('web')];
      dialog.openMove(block, 'Montrel');
      await settle();
      expect(text()).toContain('Coincide con «Rato de web» (09:00 a 12:00).');
    });
  });

  describe('sin hueco antes de la fecha límite', () => {
    it('no elige hora, y se puede aceptar el posterior', async () => {
      firstSlot.mockReturnValue(of(slot(at(9, 0, 15), 60, true)));
      dialog.openReserve(task);
      await settle();

      expect(text()).toContain('No hay ningún hueco hasta su fecha límite (jue, 14 ene)');
      expect(form()[1]).toBe('');
      expect(button('Reservar')!.disabled).toBe(true);

      button('Usar el vie, 15 ene, 09:00')!.click();
      await settle();
      expect(form()).toEqual(['2027-01-15', '09:00']);
      expect(text()).not.toContain('No hay ningún hueco');
      button('Reservar')!.click();
      await settle();
      expect(service.reserveBlock).toHaveBeenCalledWith('t1', expect.objectContaining({ startUtc: at(9, 0, 15).toISOString() }));
    });

    it('sin ninguno en 60 días queda elegir la hora a mano', async () => {
      firstSlot.mockReturnValue(of({ slot: null, calendar: null }));
      dialog.openReserve(task);
      await settle();
      expect(text()).toContain('en los próximos 60 días');
      expect(button('Usar')).toBeUndefined();
      dialog['edit'](dialog['time'], '21:00');
      await settle();
      expect(button('Reservar')!.disabled).toBe(false);
    });
  });
});
