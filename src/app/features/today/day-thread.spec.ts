import { TodayEvent, TodayHabit, TodayReminder, TodaySession, TodayView } from '../../core/models';
import { MIN_WIDTH, buildDayThread, daySummary } from './day-thread';

const DAY = '2026-12-22';
/** Una hora local del día, como la da la API: UTC sin zona. */
const utc = (hour: number, minute = 0, day = 22, month = 12) =>
  new Date(2026, month - 1, day, hour, minute).toISOString().replace('Z', '');
const at = (hour: number, minute = 0) => new Date(2026, 11, 22, hour, minute);

const event = (startUtc: string, endUtc: string, over: Partial<TodayEvent> = {}): TodayEvent => ({
  title: 'Reunión', startUtc, endUtc, allDay: false, location: null, calendarName: 'Trabajo', calendarColor: '#4f46e5',
  areaId: null, areaName: null, ...over,
});
const reminder = (dueAt: string): TodayReminder => ({ id: 'r', text: 'Llamar', dueAt, noteTitle: null });
const build = (events: TodayEvent[], reminders: TodayReminder[] = [], now = at(13, 35), habits: TodayHabit[] = []) =>
  buildDayThread(events, reminders, habits, DAY, now);

describe('buildDayThread', () => {
  it('cubre de 8 a 22 y sitúa cada evento y la hora actual', () => {
    const thread = build([event(utc(16), utc(18)), event(utc(10), utc(11))]);

    expect(thread.hours[0]).toEqual({ label: '8', left: 0 });
    expect(thread.hours.at(-1)).toEqual({ label: '22', left: 100 });
    expect(thread.items.map((i) => i.time)).toEqual(['10:00 a 11:00', '16:00 a 18:00']);
    expect(thread.items.map((i) => i.done)).toEqual([true, false]);
    expect(thread.items[0].left).toBeCloseTo((2 / 14) * 100);
    expect(thread.now).toBeCloseTo((5 + 35 / 60) / 14 * 100);
  });

  it('separa en carriles los que se solapan y junta los que no', () => {
    const lanes = (...events: TodayEvent[]) => build(events).items.map((i) => i.lane);
    expect(lanes(event(utc(10), utc(11)), event(utc(10), utc(11)))).toEqual([0, 1]);
    expect(lanes(event(utc(10), utc(12)), event(utc(12), utc(14)))).toEqual([0, 0]);
    // No se solapan, pero sus títulos no cabrían uno junto al otro.
    expect(lanes(event(utc(10), utc(10, 30)), event(utc(10, 30), utc(11)))).toEqual([0, 1]);
  });

  it('se amplía de madrugada y de noche', () => {
    const thread = build([event(utc(6), utc(7))], [reminder(utc(23, 30))]);
    expect(thread.hours[0].label).toBe('6');
    expect(thread.items[0].left).toBe(0);
    // Cerca del final el hueco se adelanta y la marca queda en su hora.
    const last = thread.items[1];
    expect(last.left + last.width).toBeCloseTo(100);
    expect(last.left + (last.barLeft / 100) * last.width).toBeCloseTo((17.5 / 18) * 100);
  });

  it('recorta al día lo que cruza la medianoche', () => {
    const thread = build([
      event(utc(23, 0, 21), utc(2)),
      event(utc(22), utc(3, 0, 23)),
      event(utc(12, 0, 21), utc(12, 0, 23)),
    ]);
    expect(thread.items.map((i) => i.time)).toEqual(['Hasta las 02:00', 'Todo el día', 'Desde las 22:00']);
    for (const item of thread.items) {
      expect(item.left).toBeGreaterThanOrEqual(0);
      expect(item.left + item.width).toBeLessThanOrEqual(100.001);
    }
  });

  it('deja aparte los de todo el día', () => {
    const thread = build([event(utc(0), utc(0, 0, 23), { allDay: true })]);
    expect(thread.items).toEqual([]);
    expect(thread.allDay).toHaveLength(1);
  });

  it('ordena juntos eventos y recordatorios', () => {
    const thread = build([event(utc(18), utc(19))], [reminder(utc(17, 30))]);
    expect(thread.items.map((i) => [i.kind, i.time])).toEqual([['reminder', '17:30'], ['event', '18:00 a 19:00']]);
    expect(thread.items[0].width).toBe(MIN_WIDTH);
    expect(thread.items[0].barWidth).toBe(0);
  });

  it('sitúa los hábitos con hora, y solo están hechos si se han cumplido', () => {
    const habit = (over: Partial<TodayHabit>): TodayHabit => ({ id: 'h', name: 'Gimnasio', icon: null, color: null, doneToday: false, currentStreak: 0, ...over });
    const thread = build([event(utc(16), utc(17))], [], at(21), [
      habit({ startTime: '18:00', durationMinutes: 60 }),
      habit({ name: 'Correr', startTime: '07:00', durationMinutes: 30, doneToday: true }),
      habit({ name: 'Leer' }),
    ]);
    expect(thread.items.map((i) => [i.kind, i.title, i.time, i.done])).toEqual([
      ['habit', 'Correr', '07:00 a 07:30', true], ['event', 'Reunión', '16:00 a 17:00', true], ['habit', 'Gimnasio', '18:00 a 19:00', false],
    ]);
    expect(thread.hours[0].label).toBe('7');
  });

  describe('pomodoros', () => {
    const session = (id: string, from: [number, number], to: [number, number], over: Partial<TodaySession> = {}): TodaySession => ({
      id, startUtc: utc(...from), endUtc: utc(...to), workedSeconds: 1500, complete: true, taskId: 't', taskTitle: 'Práctica 2',
      areaId: 'calculo', areaName: 'Cálculo', ...over,
    });
    const items = (sessions: TodaySession[], events: TodayEvent[] = []) => buildDayThread(events, [], [], DAY, at(21), sessions).items;

    it('agrupa los seguidos de lo mismo y suma lo dedicado', () => {
      const [group, ...rest] = items([session('2', [10, 30], [10, 55]), session('1', [10, 0], [10, 25]), session('3', [11, 0], [11, 25])]);
      expect(rest).toEqual([]);
      expect([group.title, group.time, group.details]).toEqual(['Práctica 2', '10:00 a 11:25', ['3 pomodoros, 1 h 15 min', 'Cálculo']]);
      expect(group.sessions!.map((s) => s.id)).toEqual(['1', '2', '3']);
    });

    it('separa los de otra tarea, otro elemento o más de 30 minutos después', () => {
      const groups = items([
        session('1', [9, 0], [9, 25]),
        session('2', [9, 55], [10, 20]),
        session('3', [10, 51], [11, 16]),
        session('4', [11, 20], [11, 45], { taskId: null, taskTitle: null }),
        session('5', [11, 50], [12, 15], { taskId: null, taskTitle: null, areaId: 'fisica', areaName: 'Física' }),
      ]);
      expect(groups.map((g) => [g.title, g.sessions!.length])).toEqual([['Práctica 2', 2], ['Práctica 2', 1], ['Cálculo', 1], ['Física', 1]]);
      expect(groups[2].details).toEqual(['25 min']);
    });

    it('se ve junto al bloque planificado, sin taparlo', () => {
      const both = items([session('1', [10, 20], [10, 45])], [event(utc(10), utc(11))]);
      expect(both.map((i) => [i.kind, i.lane])).toEqual([['event', 0], ['focus', 1]]);
    });

    it('recorta al día el que cruza la medianoche', () => {
      const [item] = items([{ ...session('1', [0, 0], [0, 15]), startUtc: utc(23, 50, 21) }]);
      expect([item.time, item.start]).toEqual(['Hasta las 00:15', at(0).getTime()]);
    });
  });

  it('sin hora actual si la vista es de otro día', () => {
    expect(build([], [], new Date(2026, 11, 23, 0, 5)).now).toBeNull();
  });

  it('coloca bien los días de cambio de hora', () => {
    // En España, el 29 de marzo tiene 23 horas y el 25 de octubre, 25; en otra zona, 24.
    for (const [month, date, day] of [[3, 29, '2026-03-29'], [10, 25, '2026-10-25']] as const) {
      const thread = buildDayThread(
        [event(utc(1, 0, date, month), utc(4, 0, date, month)), event(utc(23, 0, date, month), utc(0, 0, date + 1, month))],
        [], [], day, new Date(2026, month - 1, date, 12),
      );
      const [night, last] = thread.items;
      expect(night.time).toBe('01:00 a 04:00');
      expect(last.left + last.width).toBeCloseTo(100);
      expect(thread.hours.map((h) => h.left)).toEqual([...thread.hours.map((h) => h.left)].sort((a, b) => a - b));
      expect(thread.now).toBeGreaterThan(night.left + (night.barWidth / 100) * night.width);
    }
  });
});

describe('daySummary', () => {
  const section = <T>(items: T[], total = items.length) => ({ items, total });
  const task = (status = 'todo') => ({ status }) as TodayView['overdue']['items'][number];
  const view = (over: Partial<TodayView>): TodayView => ({
    date: DAY, areaId: null, overdue: section([]), events: section([]), calendar: null, dueToday: section([]),
    inProgress: section([]), reminders: section([]), resurfacedNote: null, ...over,
  });
  const later = event(utc(16), utc(18));
  const summary = (over: Partial<TodayView>) => daySummary(view(over), at(13, 35));

  it('cuenta lo que queda y lo vencido', () => {
    expect(
      summary({ events: section([event(utc(10), utc(11)), later, later]), overdue: section([task(), task()]), dueToday: section([task(), task(), task('done')]) }),
    ).toBe('Te quedan dos eventos y cuatro tareas. Dos ya han vencido.');
  });

  it('concuerda en singular', () => {
    expect(summary({ events: section([later]) })).toBe('Te queda un evento.');
    expect(summary({ overdue: section([task()]) })).toBe('Te queda una tarea. La tarea ya ha vencido.');
    expect(summary({ events: section([later]), dueToday: section([task()]) })).toBe('Te quedan un evento y una tarea.');
    expect(summary({ overdue: section([task()]), dueToday: section([task()]) })).toBe('Te quedan dos tareas. Una ya ha vencido.');
  });

  it('usa cifras a partir de once y cuenta lo que no se ha enviado', () => {
    expect(summary({ overdue: section([task()], 12) })).toBe('Te quedan 12 tareas. 12 ya han vencido.');
  });

  it('sin nada pendiente lo dice', () => {
    expect(summary({ dueToday: section([task('done')]) })).toBe('No te queda ningún evento ni ninguna tarea para hoy.');
  });
});
