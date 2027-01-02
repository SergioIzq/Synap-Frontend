import { DEFAULT_CYCLE, FOCUS_CYCLE_KEY, FOCUS_SERIES_KEY, addToSeries, cycleError, readBreak, readCycle, readFocusArea, resetSeries, saveCycle, saveFocusArea } from './focus-preferences';

const MIN = 60_000;

/** sesiones-pomodoro 2.1 y 2.5. */
describe('focus-preferences', () => {
  beforeEach(() => localStorage.clear());

  it('empieza en 25, 5, 15 y 4, y recuerda lo elegido', () => {
    expect(readCycle()).toEqual({ focus: 25, shortBreak: 5, longBreak: 15, every: 4 });
    saveCycle({ focus: 50, shortBreak: 10, longBreak: 20, every: 3 });
    expect(readCycle()).toEqual({ focus: 50, shortBreak: 10, longBreak: 20, every: 3 });
  });

  it('un valor guardado que no vale vuelve al de siempre', () => {
    localStorage.setItem(FOCUS_CYCLE_KEY, JSON.stringify({ focus: 200, shortBreak: '5', longBreak: 30 }));
    expect(readCycle()).toEqual({ ...DEFAULT_CYCLE, longBreak: 30 });
    localStorage.setItem(FOCUS_CYCLE_KEY, 'roto');
    expect(readCycle()).toEqual(DEFAULT_CYCLE);
  });

  it('dice el límite de cada valor', () => {
    expect(cycleError('focus', 200)).toBe('El máximo son 120 minutos.');
    expect(cycleError('focus', 9)).toBe('El mínimo son 10 minutos.');
    expect(cycleError('every', 9)).toBe('El máximo son 8 pomodoros.');
    expect(cycleError('shortBreak', NaN)).toContain('número entero');
    expect([cycleError('focus', 10), cycleError('focus', 120), cycleError('longBreak', 60)]).toEqual([null, null, null]);
  });

  it('sin almacenamiento funciona con los valores de siempre', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); }, removeItem: () => { throw new Error(); } });
    try {
      saveCycle({ ...DEFAULT_CYCLE, focus: 50 });
      saveFocusArea('a');
      resetSeries();
      expect([readCycle(), readFocusArea(), readBreak(), addToSeries('1', 0, 25 * MIN)]).toEqual([DEFAULT_CYCLE, null, null, 1]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('cuenta los seguidos, una vez cada uno, y empieza de nuevo tras dos horas', () => {
    expect(addToSeries('1', 0, 25 * MIN)).toBe(1);
    expect(addToSeries('1', 0, 25 * MIN)).toBe(1);
    expect(addToSeries('2', 145 * MIN, 170 * MIN)).toBe(2);
    expect(addToSeries('3', 291 * MIN, 316 * MIN)).toBe(1);
    localStorage.setItem(FOCUS_SERIES_KEY, '"roto"');
    expect(addToSeries('4', 0, 0)).toBe(1);
  });
});
