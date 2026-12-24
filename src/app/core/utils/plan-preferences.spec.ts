import {
  DEFAULT_HOURS, PLAN_HOURS_KEY, PLAN_ON_CREATE_KEY, PLAN_WEEKENDS_KEY,
  readHours, readPlanOnCreate, readWeekends, saveHours, savePlanOnCreate, saveWeekends,
} from './plan-preferences';

/** planificar-al-crear-tarea 2.1. */
describe('Preferencias de planificación', () => {
  beforeEach(() => localStorage.clear());

  it('sin nada guardado: horario por defecto, sin fines de semana y planificando al crear', () => {
    expect([readHours(), readWeekends(), readPlanOnCreate()]).toEqual([DEFAULT_HOURS, false, true]);
  });

  it('recuerda lo elegido', () => {
    saveHours({ ...DEFAULT_HOURS, from: '08:00', to: '15:00' });
    saveWeekends(true);
    savePlanOnCreate(false);
    expect([readHours().from, readHours().to, readWeekends(), readPlanOnCreate()]).toEqual(['08:00', '15:00', true, false]);
  });

  it('un valor corrupto vale como ninguno', () => {
    for (const hours of ['{', '{"from":"x"}', '{"from":"20:00"}']) {
      localStorage.setItem(PLAN_HOURS_KEY, hours);
      expect(readHours()).toEqual(DEFAULT_HOURS);
    }
    localStorage.setItem(PLAN_WEEKENDS_KEY, 'sí');
    localStorage.setItem(PLAN_ON_CREATE_KEY, '0');
    expect([readWeekends(), readPlanOnCreate()]).toEqual([false, true]);
  });
});
