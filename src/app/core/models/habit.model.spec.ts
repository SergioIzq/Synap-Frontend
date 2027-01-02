import { Habit, canMarkHabitDay, habitDayState, habitFrequencyLabel, habitGridWeeks, habitRange, habitTimeLabel } from './habit.model';

const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Gimnasio',
  icon: null,
  color: null,
  frequency: 'weekdays',
  startTime: null,
  durationMinutes: null,
  days: [1, 3, 5],
  createdOn: '2026-12-01',
  archivedAt: null,
  scheduledToday: false,
  doneToday: false,
  currentStreak: 0,
  bestStreak: 0,
  completionRate: null,
  checks: ['2026-12-14'],
  ...over,
});

// Jueves 17 de diciembre de 2026.
const today = '2026-12-17';

/** habitos 2.3 - la cuadrícula aplica las mismas reglas que la API (specs/habitos). */
describe('habit.model', () => {
  it('la hora va de principio a fin, también hasta medianoche, y sin hora no dice nada', () => {
    expect(habitTimeLabel({ startTime: '18:00', durationMinutes: 60 })).toBe('18:00 a 19:00');
    expect(habitTimeLabel({ startTime: '22:30', durationMinutes: 90 })).toBe('22:30 a 00:00');
    expect(habitTimeLabel({ startTime: null, durationMinutes: null })).toBe('');
    expect(habitRange(today, {})).toBeNull();
  });

  it('conserva la hora de reloj en los días de cambio de hora', () => {
    for (const day of ['2026-03-28', '2026-03-29', '2026-10-25']) {
      const { start, end } = habitRange(day, { startTime: '18:00', durationMinutes: 60 })!;
      expect([start.getHours(), end.getHours(), start.getDate()]).toEqual([18, 19, Number(day.slice(8))]);
    }
  });

  it('un hábito antiguo tiene 8 semanas de lunes a domingo que terminan en la de hoy', () => {
    const weeks = habitGridWeeks(today, '2025-12-01');

    expect(weeks).toHaveLength(8);
    expect(weeks[7][0]).toBe('2026-12-14');
    expect(weeks[7][6]).toBe('2026-12-20');
    expect(weeks[0][0]).toBe('2026-10-26');
  });

  it('las semanas empiezan en la de su creación', () => {
    expect(habitGridWeeks(today, today).map((w) => w[0])).toEqual(['2026-12-14']);
    // Miércoles de hace tres semanas.
    expect(habitGridWeeks(today, '2026-11-25').map((w) => w[0])).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    // Un domingo sigue siendo de su semana.
    expect(habitGridWeeks(today, '2026-12-13')).toHaveLength(2);
    // Creado «mañana» tras cambiar de zona horaria.
    expect(habitGridWeeks(today, '2026-12-21')).toHaveLength(1);
  });

  it('pinta cumplido, fallado, no programado, pendiente y futuro', () => {
    const h = habit();

    expect(habitDayState(h, '2026-12-14', today)).toBe('done'); // lunes marcado
    expect(habitDayState(h, '2026-12-16', today)).toBe('missed'); // miércoles sin marcar
    expect(habitDayState(h, '2026-12-15', today)).toBe('off'); // martes
    expect(habitDayState(h, '2026-11-30', today)).toBe('before'); // lunes, antes de crearlo
    expect(habitDayState(habit({ days: [4] }), today, today)).toBe('pending');
    expect(habitDayState(h, '2026-12-18', today)).toBe('future');
    expect(habitDayState(h, '2026-12-19', today)).toBe('off'); // sábado que viene
  });

  it('solo se marcan días programados de hoy y los 7 anteriores', () => {
    const h = habit({ days: [0, 1, 2, 3, 4, 5, 6], frequency: 'daily' });

    expect(canMarkHabitDay(h, today, today)).toBe(true);
    expect(canMarkHabitDay(h, '2026-12-10', today)).toBe(true);
    expect(canMarkHabitDay(h, '2026-12-09', today)).toBe(false);
    expect(canMarkHabitDay(h, '2026-12-18', today)).toBe(false);
    expect(canMarkHabitDay(habit(), '2026-12-15', today)).toBe(false); // martes no programado
    expect(canMarkHabitDay(habit({ archivedAt: '2026-12-16T10:00:00' }), '2026-12-16', today)).toBe(false);
  });

  it('describe la frecuencia', () => {
    expect(habitFrequencyLabel(habit())).toBe('L, X, V');
    expect(habitFrequencyLabel(habit({ frequency: 'daily' }))).toBe('Todos los días');
  });
});
