import { Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { FocusSession, FocusTarget } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { FocusService } from '../../../core/services/api/focus.service';
import { TaskService } from '../../../core/services/api/task.service';
import { FocusNotice, FocusStore } from '../../../core/stores/focus.store';
import { focusSession } from '../../../core/stores/focus.testing';
import { DEFAULT_CYCLE, FocusBreak, FocusCycle, saveFocusArea } from '../../../core/utils/focus-preferences';
import { AreasStore } from '../../areas/store/areas.store';
import { FocusTimeComponent } from './focus-time.component';
import { FocusTimerComponent } from './focus-timer.component';
import { StartFocusDialogComponent } from './start-focus-dialog.component';

/** sesiones-pomodoro 2.3, 2.4, 2.5 y 2.8. */
describe('pomodoros en pantalla', () => {
  const areas = ['calculo', 'fisica'].map((id) => ({ id, name: id, pathLabel: id, color: null, icon: null, depth: 0 }));
  const task = (id: string, status = 'todo', areaId = 'calculo') => ({ id, title: `Tarea ${id}`, status, areaId, areaName: areaId });
  const areaTasks = vi.fn();
  const getTask = vi.fn();
  const totals = vi.fn();
  const confirm = vi.fn();
  const makeStore = () => ({
    session: signal<FocusSession | null>(null), rest: signal<FocusBreak | null>(null), notice: signal<FocusNotice | null>(null),
    request: signal<FocusTarget | null>(null), remaining: signal(872), busy: signal(false), spotlight: signal(0), changes: signal(0),
    cycle: signal<FocusCycle>(DEFAULT_CYCLE), setCycle: vi.fn(), start: vi.fn(), pause: vi.fn(), resume: vi.fn(), finish: vi.fn(),
    discard: vi.fn(), takeBreak: vi.fn(), again: vi.fn(), completeTask: vi.fn(), skipBreak: vi.fn(), dismissNotice: vi.fn(), open: vi.fn(),
    closeRequest: vi.fn(),
  });
  let store: ReturnType<typeof makeStore>;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    [areaTasks, getTask, totals, confirm].forEach((fn) => fn.mockReset());
    areaTasks.mockReturnValue(of([task('a'), task('b', 'done')]));
    store = makeStore();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FocusStore, useValue: store },
        { provide: AreaService, useValue: { tasks: areaTasks } },
        { provide: TaskService, useValue: { get: getTask } },
        { provide: FocusService, useValue: { totals } },
        { provide: ConfirmationService, useValue: { confirm } },
        {
          provide: AreasStore,
          useValue: {
            loaded: signal(true), error: signal(null), options: signal(areas), ensureLoaded: async () => undefined,
            node: (id: string | null) => areas.find((a) => a.id === id),
          },
        },
      ],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }
  async function render<T>(type: Type<T>, inputs: Record<string, unknown> = {}): Promise<{ fixture: ComponentFixture<T>; el: HTMLElement }> {
    const fixture = TestBed.createComponent(type);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const textOf = (el: HTMLElement) => el.textContent!.replace(/\s+/g, ' ').trim();
  const button = (name: string, root: ParentNode = document) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name);

  describe('diálogo de empezar', () => {
    async function open(target: FocusTarget) {
      const { fixture } = await render(StartFocusDialogComponent);
      store.request.set(target);
      await settle(fixture);
      return { fixture, dialog: fixture.componentInstance };
    }

    it('desde una tarea viene todo puesto y basta con confirmar', async () => {
      const { dialog } = await open({ areaId: 'calculo', taskId: 'a', taskTitle: 'Tarea a' });
      await dialog['start']();
      expect(store.start).toHaveBeenCalledWith('calculo', 'a', 25);
    });

    it('desde un bloque averigua el elemento por su tarea', async () => {
      getTask.mockReturnValue(of(task('a')));
      const { dialog } = await open({ taskId: 'a', taskTitle: 'Tarea a' });
      expect([dialog['areaId'](), dialog['taskId']()]).toEqual(['calculo', 'a']);
    });

    it('sin origen propone el último usado, si todavía existe, y deja empezar sin tarea', async () => {
      saveFocusArea('fisica');
      const { dialog } = await open({});
      await dialog['start']();
      expect(store.start).toHaveBeenCalledWith('fisica', null, 25);
    });

    it('un último usado que ya no existe no se propone', async () => {
      saveFocusArea('borrado');
      const { dialog } = await open({});
      expect(dialog['areaId']()).toBeNull();
      await dialog['start']();
      expect(store.start).not.toHaveBeenCalled();
    });

    it('cambiar de elemento vacía la tarea y ofrece las no hechas del nuevo y sus descendientes', async () => {
      const { fixture, dialog } = await open({ areaId: 'calculo', taskId: 'a', taskTitle: 'Tarea a' });
      areaTasks.mockReturnValue(of([task('c', 'todo', 'fisica'), task('d', 'done', 'fisica')]));
      dialog['changeArea']('fisica');
      await settle(fixture);
      expect(areaTasks).toHaveBeenLastCalledWith('fisica', true);
      expect([dialog['taskId'](), dialog['tasks']().map((t) => t.id)]).toEqual([null, ['c']]);
    });

    it('si falla, sigue abierto con lo elegido y el error', async () => {
      const { fixture, dialog } = await open({ areaId: 'calculo', taskId: 'a', taskTitle: 'Tarea a' });
      store.start.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { error: { message: 'La tarea ya está hecha.' } } }));
      await dialog['start']();
      await settle(fixture);
      expect(document.body.textContent).toContain('La tarea ya está hecha.');
      expect([dialog['visible'](), dialog['areaId'](), dialog['taskId']()]).toEqual([true, 'calculo', 'a']);
    });

    it('si no se cargan las tareas, se puede empezar igual', async () => {
      areaTasks.mockReturnValue(throwError(() => new Error()));
      const { dialog } = await open({ areaId: 'calculo' });
      expect(document.body.textContent).toContain('No se pudieron cargar las tareas.');
      await dialog['start']();
      expect(store.start).toHaveBeenCalledWith('calculo', null, 25);
    });

    it('un valor fuera de rango dice el máximo y no se guarda ni empieza', async () => {
      const { fixture, dialog } = await open({ areaId: 'calculo' });
      const input = document.querySelector<HTMLInputElement>('#focus-minutes')!;
      const type = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      };
      type('200');
      await settle(fixture);
      expect(document.querySelector('#focus-minutes-error')!.textContent).toBe('El máximo son 120 minutos.');
      await dialog['start']();
      expect(store.start).not.toHaveBeenCalled();
      expect(store.setCycle).toHaveBeenLastCalledWith(DEFAULT_CYCLE);

      type('50');
      expect(store.setCycle).toHaveBeenLastCalledWith({ ...DEFAULT_CYCLE, focus: 50 });
    });
  });

  describe('temporizador', () => {
    it('sin nada en marcha no ocupa sitio', async () => {
      const { el } = await render(FocusTimerComponent);
      expect(el.querySelector('section')).toBeNull();
    });

    it('enseña el tiempo y la tarea, también en el título, y permite las acciones', async () => {
      const title = TestBed.inject(Title);
      title.setTitle('Synap');
      store.session.set(focusSession());
      const { fixture, el } = await render(FocusTimerComponent);
      expect(textOf(el)).toContain('Quedan 14:32');
      expect(textOf(el)).toContain('Práctica 2');
      expect(title.getTitle()).toBe('14:32 Práctica 2');
      button('Pausar', el)!.click();
      button('Terminar ya', el)!.click();
      expect([store.pause.mock.calls.length, store.finish.mock.calls.length]).toEqual([1, 1]);

      store.session.set(focusSession({ status: 'paused' }));
      await settle(fixture);
      button('Seguir', el)!.click();
      expect(store.resume).toHaveBeenCalled();

      store.session.set(null);
      await settle(fixture);
      expect(title.getTitle()).toBe('Synap');
    });

    it('no anuncia cada segundo', async () => {
      store.session.set(focusSession());
      const { fixture, el } = await render(FocusTimerComponent);
      const status = el.querySelector('[role=status]')!;
      expect(status.textContent).toBe('Pomodoro en marcha');
      store.remaining.set(871);
      await settle(fixture);
      expect(status.textContent).toBe('Pomodoro en marcha');
      expect(el.querySelector('[role=timer]')!.hasAttribute('aria-live')).toBe(false);
    });

    it('descartar pide confirmación', async () => {
      store.session.set(focusSession());
      const { el } = await render(FocusTimerComponent);
      button('Descartar', el)!.click();
      expect(store.discard).not.toHaveBeenCalled();
      (confirm.mock.calls[0][0] as Confirmation).accept!();
      expect(store.discard).toHaveBeenCalledWith('s1');
    });

    it('recibe el foco cuando se quiere empezar otro', async () => {
      store.session.set(focusSession());
      const { fixture, el } = await render(FocusTimerComponent);
      document.body.appendChild(el);
      store.spotlight.set(1);
      await settle(fixture);
      expect(document.activeElement).toBe(el.querySelector('section'));
      el.remove();
    });

    it('al terminar ofrece descansar, otro y marcar la tarea solo si la hay', async () => {
      const notice: FocusNotice = { kind: 'focus', session: focusSession(), breakMinutes: 15, longBreak: true, taskDone: false };
      store.notice.set(notice);
      const { fixture, el } = await render(FocusTimerComponent);
      button('Descanso largo, 15 min', el)!.click();
      button('Empezar otro', el)!.click();
      button('Marcar tarea como hecha', el)!.click();
      button('Cerrar aviso', el)!.click();
      for (const fn of [store.takeBreak, store.again, store.completeTask, store.dismissNotice]) expect(fn).toHaveBeenCalledOnce();

      store.notice.set({ ...notice, session: focusSession({ taskId: null, taskTitle: null }), longBreak: false, breakMinutes: 5 });
      await settle(fixture);
      expect(button('Descansar 5 min', el)).toBeTruthy();
      expect(button('Marcar tarea como hecha', el)).toBeUndefined();
    });

    it('el descanso ocupa el lugar del temporizador y se puede saltar', async () => {
      store.rest.set({ endsAt: 0, minutes: 15, long: true, areaId: 'calculo', taskId: null, focusMinutes: 25 });
      const { el } = await render(FocusTimerComponent);
      expect(textOf(el)).toContain('Descanso largo');
      button('Saltar', el)!.click();
      expect(store.skipBreak).toHaveBeenCalled();
    });
  });

  describe('tiempo dedicado', () => {
    const time = (totalMinutes: number, completed = 0, weekMinutes = totalMinutes) =>
      of({ totalSeconds: totalMinutes * 60, totalCompleted: completed, weekSeconds: weekMinutes * 60, weekCompleted: completed });

    it('en una tarea, frente a su estimación', async () => {
      totals.mockReturnValue(time(75, 3));
      const { el } = await render(FocusTimeComponent, { areaId: 'calculo', taskId: 't1', estimatedMinutes: 120 });
      expect(totals).toHaveBeenCalledWith({ taskId: 't1' });
      expect(textOf(el)).toMatch(/1 h 15 min de 2 h ?3 pomodoros completos/);
      expect(textOf(el)).not.toContain('más de lo estimado');
    });

    it('sin estimación solo lo dedicado, y superada lo dice con texto', async () => {
      totals.mockReturnValue(time(75, 1));
      const { fixture, el } = await render(FocusTimeComponent, { areaId: 'calculo', taskId: 't1' });
      expect(textOf(el)).toMatch(/dedicado ?1 h 15 min ?1 pomodoro completo/);
      fixture.componentRef.setInput('estimatedMinutes', 60);
      await settle(fixture);
      expect(textOf(el)).toContain('15 min más de lo estimado');
    });

    it('en un elemento, el de esta semana y el total', async () => {
      totals.mockReturnValue(time(300, 12, 180));
      const { el } = await render(FocusTimeComponent, { areaId: 'universidad' });
      expect(totals).toHaveBeenCalledWith({ areaId: 'universidad' });
      expect(textOf(el)).toMatch(/3 h esta semana ?5 h en total, 12 pomodoros completos/);
    });

    /** bloques-por-ambito 2.5. */
    it('en un elemento con tiempo reservado, lo dedicado frente a lo reservado', async () => {
      const reserved = (week: number, hours: number | null) =>
        of({ totalSeconds: week * 3600, totalCompleted: 0, weekSeconds: week * 3600, weekCompleted: 0, weekReservedSeconds: hours === null ? null : hours * 3600 });
      const shown = async (week: number, hours: number | null, over = {}) => {
        totals.mockReturnValue(reserved(week, hours));
        return textOf((await render(FocusTimeComponent, { areaId: 'universidad', ...over })).el);
      };
      expect(await shown(3, 5)).toContain('3 h de 5 h reservadas esta semana');
      expect(await shown(0, 2)).toContain('0 min de 2 h reservadas esta semana');
      expect(await shown(0, 0.5, { canStart: false })).toContain('0 min de 30 min reservados');
      for (const unknown of [0, null]) expect(await shown(3, unknown)).toMatch(/dedicado ?3 h esta semana/);
    });

    it('se actualiza al terminar un pomodoro', async () => {
      totals.mockReturnValue(time(25, 1));
      const { fixture, el } = await render(FocusTimeComponent, { areaId: 'calculo', taskId: 't1' });
      totals.mockReturnValue(time(50, 2));
      store.changes.set(1);
      await settle(fixture);
      expect(textOf(el)).toMatch(/50 min ?2 pomodoros/);
    });

    it('hecha se ve sin la acción de empezar; sin tiempo ni acción no aparece', async () => {
      totals.mockReturnValue(time(25, 1));
      const { el } = await render(FocusTimeComponent, { areaId: 'calculo', taskId: 't1', canStart: false });
      expect(textOf(el)).toContain('25 min');
      expect(button('Empezar pomodoro', el)).toBeUndefined();
      totals.mockReturnValue(time(0));
      expect((await render(FocusTimeComponent, { areaId: 'archivado', canStart: false })).el.querySelector('section')).toBeNull();
    });

    it('si no puede leerse lo dice y deja empezar', async () => {
      totals.mockReturnValue(throwError(() => new Error()));
      const { el } = await render(FocusTimeComponent, { areaId: 'calculo' });
      expect(textOf(el)).toContain('No se ha podido leer.');
      button('Empezar pomodoro', el)!.click();
      expect(store.open).toHaveBeenCalledWith({ areaId: 'calculo', taskId: null, taskTitle: null });
    });
  });
});
