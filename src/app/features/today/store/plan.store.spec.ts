import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { nextDayIso, todayIso } from '../../../core/models';
import { PlanService } from '../../../core/services/api/plan.service';
import { AreasStore } from '../../areas/store/areas.store';
import { CalendarDto, ReserveBlockRequest } from '../../calendar/services/calendar.models';
import { CalendarService } from '../../calendar/services/calendar.service';
import { CalendarStore } from '../../calendar/store/calendar.store';
import { ALL_AREAS } from '../plan-link';
import { DEFAULT_HOURS, PLAN_HOURS_KEY, hoursError } from '../../../core/utils/plan-preferences';
import { PlanStore, initialDay } from './plan.store';
import { dayPlan, planCalendar, planEvent, planItem, reservedBlock } from './plan.testing';
import { TodayStore } from './today.store';

const rejected = (status: number, message?: string) =>
  throwError(() => new HttpErrorResponse({ status, error: message ? { isSuccess: false, error: { message } } : null }));

/** planificar-mi-dia 2.4 y 2.6 (specs/planificacion-del-dia). */
describe('PlanStore', () => {
  let service: { get: ReturnType<typeof vi.fn> };
  let blocks: { listBlocks: ReturnType<typeof vi.fn>; reserveBlock: ReturnType<typeof vi.fn> };
  let calendars: ReturnType<typeof signal<CalendarDto[]>>;

  function create(area: string | null = null): PlanStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        PlanStore,
        { provide: PlanService, useValue: service },
        { provide: CalendarService, useValue: blocks },
        { provide: CalendarStore, useValue: { calendars, error: signal(null), loadCalendars: vi.fn().mockResolvedValue(undefined) } },
        { provide: AreasStore, useValue: { ensureLoaded: vi.fn().mockResolvedValue(undefined), isWithin: (id: string | null, ancestor: string) => id === ancestor || (ancestor === 'montrel' && id === 'web') } },
        { provide: TodayStore, useValue: { area: signal(area) } },
      ],
    });
    return TestBed.inject(PlanStore);
  }

  const bodies = () => blocks.reserveBlock.mock.calls.map(([, body]) => body as ReserveBlockRequest);
  const entry = (store: PlanStore, id: string) => store.entries().find((e) => e.task.id === id)!;

  beforeEach(() => {
    localStorage.clear();
    service = { get: vi.fn(() => of(dayPlan({ items: [planItem('a', '09:00', '10:00'), planItem('b', '10:00', '11:00'), planItem('c', '12:00', '12:45')] }))) };
    blocks = { listBlocks: vi.fn(() => of([])), reserveBlock: vi.fn((_: string, body: ReserveBlockRequest) => of(reservedBlock(body))) };
    calendars = signal([planCalendar('personal'), planCalendar('trabajo', { areaId: 'montrel' }), planCalendar('apagado', { enabled: false })]);
  });

  it('empieza de 9 a 19 con pausa de 14 a 15 y con el ámbito de «Hoy»', async () => {
    const store = create('montrel');
    await store.setDay('today');
    expect(service.get).toHaveBeenLastCalledWith({ date: todayIso(), hours: DEFAULT_HOURS, areaId: 'montrel' });
    await store.setDay('tomorrow');
    expect(service.get).toHaveBeenLastCalledWith({ date: nextDayIso(todayIso()), hours: DEFAULT_HOURS, areaId: 'montrel' });
  });

  describe('al abrir desde un enlace', () => {
    const area = '7a1f0c52-6f0e-4c55-9a3b-0d9f5f1c2e11';
    const tomorrow = nextDayIso(todayIso());
    const asked = () => service.get.mock.calls.map(([query]) => [query.date, query.areaId]);

    it('usa el día y el ámbito que indica', async () => {
      const store = create('casa');
      store.openAt(tomorrow, area);
      await store.load();
      store.openAt(todayIso(), ALL_AREAS);
      await store.load();
      expect(asked()).toEqual([[tomorrow, area], [todayIso(), null]]);
    });

    it.each([[null, null], ['2020-01-01', ''], ['mañana', 'montrel'], [nextDayIso(tomorrow), '../x']])('ignora %s y %s', (day, areaId) => {
      const store = create('casa');
      const byDefault = store.day();
      store.openAt(day, areaId);
      expect([store.day(), store.area()]).toEqual([byDefault, 'casa']);
    });

    it('con un ámbito ajeno vuelve al de «Hoy», y si tampoco existe, a todos', async () => {
      const store = create('casa');
      const plan = of(dayPlan());
      service.get.mockImplementation((query: { areaId: string | null }) => (query.areaId === 'casa' ? plan : rejected(404)));
      store.openAt(tomorrow, area);
      await store.load();
      expect(asked()).toEqual([[tomorrow, area], [tomorrow, 'casa']]);
      expect(store.error()).toBeNull();

      service.get.mockImplementation((query: { areaId: string | null }) => (query.areaId ? rejected(404) : plan));
      store.openAt(tomorrow, area);
      await store.load();
      expect(store.area()).toBeNull();
      expect(store.error()).toBeNull();
    });
  });

  it('abre mañana si el horario de hoy ya ha terminado', () => {
    expect(initialDay(DEFAULT_HOURS, new Date(2027, 0, 14, 18, 59))).toBe('today');
    expect(initialDay(DEFAULT_HOURS, new Date(2027, 0, 14, 19, 0))).toBe('tomorrow');
    expect(initialDay(DEFAULT_HOURS, new Date(2027, 0, 14, 21, 30))).toBe('tomorrow');
  });

  it('recuerda el horario en este dispositivo, y no uno que no vale', async () => {
    let store = create();
    await store.setHours({ from: '08:00' });
    await store.setHours({ to: '15:00' });
    store = create();
    expect(store.hours()).toEqual({ ...DEFAULT_HOURS, from: '08:00', to: '15:00' });

    service.get.mockClear();
    await store.setHours({ to: '07:00' });
    expect(service.get).not.toHaveBeenCalled();
    expect(store.plan()).toBeNull();
    expect(store.error()).toContain('acabar después');
    expect(create().hours().to).toBe('15:00');

    localStorage.setItem(PLAN_HOURS_KEY, '{"from":"x"}');
    expect(create().hours()).toEqual(DEFAULT_HOURS);
  });

  it('explica por qué no vale un horario', () => {
    expect(hoursError(DEFAULT_HOURS)).toBeNull();
    expect(hoursError({ ...DEFAULT_HOURS, from: '' })).toContain('empiezas');
    expect(hoursError({ ...DEFAULT_HOURS, breakTo: '13:00' })).toContain('pausa');
    expect(hoursError({ ...DEFAULT_HOURS, to: '14:30' })).toContain('dentro del horario');
    expect(hoursError({ ...DEFAULT_HOURS, to: '14:30', hasBreak: false })).toBeNull();
  });

  it('un ámbito que ya no existe vuelve a «Todos»', async () => {
    service.get.mockImplementation(({ areaId }) => (areaId ? rejected(404) : of(dayPlan())));
    const store = create('borrado');
    await store.load();
    expect(store.area()).toBeNull();
    expect(store.plan()).not.toBeNull();
    expect(store.error()).toBeNull();
  });

  it('si el cálculo falla no deja un plan viejo que aceptar', async () => {
    const store = create();
    await store.load();
    service.get.mockReturnValue(rejected(400, 'Solo se puede planificar hoy o mañana.'));
    await store.load();
    expect(store.plan()).toBeNull();
    expect(store.pending()).toEqual([]);
    expect(store.error()).toBe('Solo se puede planificar hoy o mañana.');
  });

  it('propone el calendario ligado al ámbito de la tarea', async () => {
    const store = create();
    await store.load();
    expect(entry(store, 'a').calendarId).toBe('trabajo');
  });

  it('alargar una tarea avisa de la coincidencia y no mueve las demás', async () => {
    service.get.mockReturnValue(of(dayPlan({
      items: [planItem('a', '10:00', '11:00', { durationAssumed: true }), planItem('b', '11:00', '12:00')],
      events: [planEvent('Reunión', '11:30', '12:30'), planEvent('Festivo', '00:00', '23:00', { allDay: true })],
    })));
    const store = create();
    await store.load();
    expect(store.overlaps().get('a')).toEqual([]);
    expect(store.overlaps().get('b')).toEqual(['Reunión']);

    store.adjust('a', { time: '10:00', minutes: 120, calendarId: 'trabajo' });
    expect(store.overlaps().get('a')).toEqual(['Reunión', 'Tarea b']);
    expect(entry(store, 'b').time).toBe('11:00');
    expect(entry(store, 'a').assumed).toBe(false);
    expect(store.adjusted()).toBe(true);
  });

  /** bloques-por-ambito 2.8. */
  it('un rato de su ámbito no es una coincidencia, y uno de otro sí', async () => {
    service.get.mockReturnValue(of(dayPlan({
      items: [planItem('a', '16:00', '17:00')],
      events: [planEvent('Montrel', '16:00', '18:00', { reservedAreaId: 'montrel' }), planEvent('Universidad', '18:00', '20:00', { reservedAreaId: 'uni' })],
    })));
    const store = create();
    await store.load();
    expect(store.overlaps().get('a')).toEqual([]);

    store.adjust('a', { time: '17:30', minutes: 60, calendarId: 'trabajo' });
    expect(store.overlaps().get('a')).toEqual(['Universidad']);
  });

  it('recalcular descarta los ajustes', async () => {
    const store = create();
    await store.load();
    store.remove('a');
    expect(store.pending().map((e) => e.task.id)).toEqual(['b', 'c']);
    await store.load();
    expect(store.pending().length).toBe(3);
    expect(store.adjusted()).toBe(false);
  });

  describe('aceptar', () => {
    it('reserva en serie y por orden lo que queda en el plan', async () => {
      let running = 0;
      blocks.reserveBlock.mockImplementation((_: string, body: ReserveBlockRequest) => {
        expect(++running).toBe(1);
        return of(reservedBlock(body)).pipe((source) => { running--; return source; });
      });
      const store = create();
      await store.load();
      store.remove('b');
      expect(blocks.reserveBlock).not.toHaveBeenCalled();
      expect(await store.accept()).toBe(0);

      expect(blocks.reserveBlock.mock.calls.map(([id]) => id)).toEqual(['a', 'c']);
      expect(Date.parse(bodies()[1].endUtc) - Date.parse(bodies()[1].startUtc)).toBe(45 * 60_000);
      expect(store.pending()).toEqual([]);
      expect(blocks.listBlocks).not.toHaveBeenCalled();
    });

    it('si falla una conserva las demás y el reintento solo envía esa, con el mismo id', async () => {
      blocks.reserveBlock.mockImplementation((id: string, body: ReserveBlockRequest) =>
        id === 'b' ? rejected(400, 'Tu calendario no permite escribir.') : of(reservedBlock(body)),
      );
      const store = create();
      await store.load();
      expect(await store.accept()).toBe(1);
      expect(store.entries().map((e) => e.state)).toEqual(['reserved', 'pending', 'reserved']);
      expect(entry(store, 'b').error).toBe('Tu calendario no permite escribir.');

      blocks.reserveBlock.mockImplementation((_: string, body: ReserveBlockRequest) => of(reservedBlock(body)));
      expect(await store.accept()).toBe(0);
      expect(blocks.reserveBlock).toHaveBeenCalledTimes(4);
      expect(bodies()[3]).toEqual(bodies()[1]);
    });

    it('cambiar el calendario antes de reintentar usa otro id', async () => {
      blocks.reserveBlock.mockReturnValueOnce(rejected(400, 'No'));
      const store = create();
      await store.load();
      await store.accept();
      store.adjust('a', { time: '09:00', minutes: 60, calendarId: 'personal' });
      expect(entry(store, 'a').error).toBeNull();
      expect(await store.accept()).toBe(0);

      const [first, , , retry] = bodies();
      expect(retry.calendarId).toBe('personal');
      expect(retry.id).not.toBe(first.id);
    });

    it('si se perdió la respuesta pero el bloque existe, no lo reserva otra vez aunque se haya cambiado la hora', async () => {
      blocks.reserveBlock.mockReturnValueOnce(rejected(0));
      const store = create();
      await store.load();
      expect(await store.accept()).toBe(1);
      const lost = bodies()[0];
      blocks.listBlocks.mockReturnValue(of([reservedBlock(lost)]));
      store.adjust('a', { time: '17:00', minutes: 30, calendarId: 'trabajo' });

      expect(await store.accept()).toBe(0);
      expect(blocks.listBlocks).toHaveBeenCalledWith('a');
      expect(blocks.reserveBlock).toHaveBeenCalledTimes(3);
      // Se enseña lo que hay de verdad en el calendario.
      expect(entry(store, 'a')).toEqual(expect.objectContaining({ state: 'reserved', time: '09:00', minutes: 60 }));
    });

    it('si no se puede comprobar el bloque dudoso, no arriesga un duplicado', async () => {
      blocks.reserveBlock.mockReturnValueOnce(rejected(0));
      const store = create();
      await store.load();
      await store.accept();
      blocks.listBlocks.mockReturnValue(rejected(0));
      expect(await store.accept()).toBe(1);
      expect(blocks.reserveBlock).toHaveBeenCalledTimes(3);
      expect(entry(store, 'a').state).toBe('pending');
    });

    it('mientras reserva no se acepta otra vez ni se cambia el plan', async () => {
      const store = create();
      await store.load();
      service.get.mockClear();
      const accepting = store.accept();
      expect(store.saving()).toBe(true);
      expect(await store.accept()).toBeNull();
      store.remove('c');
      store.adjust('c', { time: '18:00', minutes: 15, calendarId: 'personal' });
      await store.setDay('tomorrow');
      await store.setHours({ from: '07:00' });
      expect(await accepting).toBe(0);
      expect(blocks.reserveBlock).toHaveBeenCalledTimes(3);
      expect(service.get).not.toHaveBeenCalled();
    });

    it('sin calendario no reserva nada', async () => {
      calendars.set([]);
      const store = create();
      await store.load();
      expect(await store.accept()).toBeNull();
      expect(blocks.reserveBlock).not.toHaveBeenCalled();
    });
  });
});
