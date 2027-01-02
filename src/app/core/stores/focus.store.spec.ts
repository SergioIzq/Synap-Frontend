import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { AreasStore } from '../../features/areas/store/areas.store';
import { FocusSession } from '../models';
import { FocusService } from '../services/api/focus.service';
import { TaskService } from '../services/api/task.service';
import { CompletionSoundService } from '../services/completion-sound.service';
import { NotificationService } from '../services/notification.service';
import { readBreak, readFocusArea } from '../utils/focus-preferences';
import { FocusStore } from './focus.store';
import { focusSession } from './focus.testing';

const MIN = 60_000;
const failure = (status: number, message = 'Mensaje del servidor') =>
  throwError(() => new HttpErrorResponse({ status, error: { error: { message } } }));

/** sesiones-pomodoro 2.2 y 2.5. */
describe('FocusStore', () => {
  const service = { start: vi.fn(), current: vi.fn(), pause: vi.fn(), resume: vi.fn(), finish: vi.fn(), discard: vi.fn() };
  const tasks = { setStatus: vi.fn() };
  const sound = { play: vi.fn(), prepare: vi.fn() };
  const notifications = { success: vi.fn(), error: vi.fn(), warn: vi.fn() };
  const refreshCounters = vi.fn(async () => undefined);
  let store: FocusStore;
  let destroy: () => void;

  /** El reloj salta sin que corran los temporizadores: un equipo suspendido. */
  const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms);
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const wake = async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
  };

  async function connect(session: FocusSession | null): Promise<void> {
    service.current.mockReturnValue(of(session));
    store = TestBed.inject(FocusStore);
    store.connect({ onDestroy: (fn: () => void) => ((destroy = fn), () => undefined) } as unknown as DestroyRef);
    await settle();
  }

  /** Empieza un pomodoro y lo deja llegar al final. */
  async function complete(id: string): Promise<void> {
    service.start.mockReturnValueOnce(of(focusSession({ id, startedAt: new Date().toISOString() })));
    await store.start('calculo', 't1', 25);
    await vi.advanceTimersByTimeAsync(25 * MIN);
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-14T10:00:00Z') });
    localStorage.clear();
    destroy = () => undefined;
    [service, tasks, sound, notifications].forEach((mock) => Object.values(mock).forEach((fn) => fn.mockReset()));
    TestBed.configureTestingModule({
      providers: [
        { provide: FocusService, useValue: service },
        { provide: TaskService, useValue: tasks },
        { provide: CompletionSoundService, useValue: sound },
        { provide: NotificationService, useValue: notifications },
        { provide: AreasStore, useValue: { refreshCounters } },
      ],
    });
  });
  afterEach(() => {
    destroy();
    vi.useRealTimers();
  });

  it('tras recargar sigue por donde iba, según el tiempo que da el servidor', async () => {
    await connect(focusSession({ remainingSeconds: 900 }));
    expect(store.remaining()).toBe(900);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(store.remaining()).toBe(890);
  });

  it('una pestaña suspendida vuelve con el tiempo correcto', async () => {
    await connect(focusSession());
    sleep(10 * MIN);
    service.current.mockReturnValue(NEVER);
    await wake();
    expect(store.remaining()).toBe(900);
  });

  it('pausado desde otro dispositivo, aparece en pausa al volver y no corre', async () => {
    await connect(focusSession());
    service.current.mockReturnValue(of(focusSession({ status: 'paused', remainingSeconds: 700 })));
    await wake();
    await vi.advanceTimersByTimeAsync(5_000);
    expect([store.session()!.status, store.remaining()]).toEqual(['paused', 700]);
  });

  it('terminado en otro dispositivo, desaparece sin avisar y se refresca lo dedicado', async () => {
    await connect(focusSession());
    service.current.mockReturnValue(of(null));
    await wake();
    expect([store.session(), store.notice(), store.changes()]).toEqual([null, null, 1]);
  });

  it('si falla pausar, muestra el error y sigue como estaba', async () => {
    await connect(focusSession());
    service.pause.mockReturnValue(failure(400));
    await store.pause();
    expect(notifications.error).toHaveBeenCalledWith('Mensaje del servidor');
    expect(store.session()!.status).toBe('running');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(store.remaining()).toBe(1490);
  });

  it('pausa y sigue con el tiempo que devuelve el servidor', async () => {
    await connect(focusSession());
    service.pause.mockReturnValue(of(focusSession({ status: 'paused', remainingSeconds: 900 })));
    service.resume.mockReturnValue(of(focusSession({ remainingSeconds: 900 })));
    await store.pause();
    await vi.advanceTimersByTimeAsync(5 * MIN);
    await store.resume();
    expect(store.remaining()).toBe(900);
  });

  it('una lectura que llega tarde no pisa una acción posterior', async () => {
    await connect(focusSession());
    const late = new Subject<FocusSession | null>();
    service.current.mockReturnValue(late);
    void store.refresh();
    service.pause.mockReturnValue(of(focusSession({ status: 'paused', remainingSeconds: 1000 })));
    await store.pause();
    late.next(focusSession());
    late.complete();
    await settle();
    expect(store.session()!.status).toBe('paused');
  });

  it('empezar con uno en marcha lo señala en lugar de abrir el diálogo', async () => {
    await connect(focusSession());
    store.open({ taskId: 't2' });
    expect([store.request(), store.spotlight()]).toEqual([null, 1]);
  });

  it('si ya hay otro en otro dispositivo, lo rechaza y pasa a verse', async () => {
    await connect(null);
    service.start.mockReturnValue(failure(409));
    service.current.mockReturnValue(of(focusSession({ id: 'otro' })));
    await expect(store.start('calculo', null, 25)).rejects.toBeTruthy();
    await settle();
    expect(store.session()!.id).toBe('otro');
  });

  it('repetir el mismo intento conserva el identificador; cambiarlo usa otro', async () => {
    await connect(null);
    service.start.mockReturnValue(failure(0));
    for (const minutes of [25, 25, 50]) await store.start('calculo', null, minutes).catch(() => undefined);
    const ids = service.start.mock.calls.map(([input]) => input.id);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('al terminar avisa con sonido, recuerda el elemento y propone el descanso corto', async () => {
    await connect(null);
    await complete('1');
    expect(sound.prepare).toHaveBeenCalled();
    expect(sound.play).toHaveBeenCalledOnce();
    expect(store.notice()).toMatchObject({ kind: 'focus', breakMinutes: 5, longBreak: false });
    expect([store.session(), store.changes(), readFocusArea()]).toEqual([null, 1, 'calculo']);
  });

  it('si terminó sin que la web lo viera, ni suena ni avisa', async () => {
    await connect(focusSession());
    service.current.mockReturnValue(of(null));
    sleep(3 * 60 * MIN);
    await wake();
    expect([sound.play.mock.calls.length, store.notice(), store.session()]).toEqual([0, null, null]);
  });

  it('el cuarto propone uno largo, y al tomarlo la serie empieza de nuevo', async () => {
    await connect(null);
    for (const id of ['1', '2', '3', '4']) await complete(id);
    expect(store.notice()).toMatchObject({ breakMinutes: 15, longBreak: true });
    store.takeBreak();
    expect(store.remaining()).toBe(900);
    await complete('5');
    expect(store.notice()).toMatchObject({ breakMinutes: 5, longBreak: false });
  });

  it('el descanso cuenta atrás, sobrevive a recargar y avisa al acabar', async () => {
    await connect(null);
    await complete('1');
    store.takeBreak();
    expect([store.notice(), store.remaining(), readBreak()?.minutes]).toEqual([null, 300, 5]);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(store.notice()!.kind).toBe('break');
    expect(sound.play).toHaveBeenCalledTimes(2);
    expect(readBreak()).toBeNull();
  });

  it('empezar durante el descanso acaba con él, con lo mismo que antes', async () => {
    await connect(null);
    await complete('1');
    store.takeBreak();
    service.start.mockReturnValue(of(focusSession({ id: '2' })));
    await store.again();
    expect(service.start).toHaveBeenLastCalledWith(expect.objectContaining({ areaId: 'calculo', taskId: 't1', minutes: 25 }));
    expect([store.rest(), store.session()!.id]).toEqual([null, '2']);
  });

  it('el descanso se puede saltar', async () => {
    await connect(null);
    await complete('1');
    store.takeBreak();
    store.skipBreak();
    expect([store.rest(), readBreak()]).toEqual([null, null]);
  });

  it('marca la tarea como hecha solo si se elige, y otro pomodoro ya va sin ella', async () => {
    await connect(null);
    await complete('1');
    expect(tasks.setStatus).not.toHaveBeenCalled();
    tasks.setStatus.mockReturnValue(of({ status: 'done', cancelledReminders: 1, nextOccurrence: null }));
    await store.completeTask();
    expect(tasks.setStatus).toHaveBeenCalledWith('t1', 'done');
    expect(notifications.success).toHaveBeenCalledWith('Tarea hecha', 'Se canceló 1 recordatorio pendiente.');
    expect(store.notice()).toMatchObject({ taskDone: true });

    service.start.mockReturnValue(of(focusSession({ id: '2', taskId: null })));
    await store.again();
    expect(service.start).toHaveBeenLastCalledWith(expect.objectContaining({ areaId: 'calculo', taskId: null }));
  });

  it('terminar antes dice lo guardado, o que no se ha guardado', async () => {
    await connect(focusSession());
    service.finish.mockReturnValue(of({ saved: true, workedSeconds: 720, complete: false }));
    await store.finish();
    expect(notifications.success).toHaveBeenCalledWith('Pomodoro terminado', '12 min guardados');
    expect([store.session(), store.notice()]).toEqual([null, null]);

    service.current.mockReturnValue(of(focusSession()));
    await store.refresh();
    service.finish.mockReturnValue(of({ saved: false, workedSeconds: 60, complete: false }));
    await store.finish();
    expect(notifications.warn).toHaveBeenCalled();
  });

  it('terminar justo cuando acababa de cumplirse lo da por completo', async () => {
    await connect(focusSession());
    service.finish.mockReturnValue(of({ saved: true, workedSeconds: 1500, complete: true }));
    await store.finish();
    expect(store.notice()).toMatchObject({ kind: 'focus' });
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('descartar, en el último segundo también, no cuenta nada', async () => {
    await connect(focusSession({ remainingSeconds: 1 }));
    service.discard.mockReturnValue(of(undefined));
    expect(await store.discard('s1')).toBe(true);
    await vi.advanceTimersByTimeAsync(5_000);
    expect([store.session(), store.notice()]).toEqual([null, null]);
  });

  it('al cerrar sesión no queda nada', async () => {
    await connect(null);
    await complete('1');
    store.takeBreak();
    store.reset();
    expect([store.rest(), store.notice(), store.session(), readBreak()]).toEqual([null, null, null, null]);
  });
});
