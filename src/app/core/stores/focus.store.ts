import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FocusSession, FocusTarget, focusLabel } from '../models';
import { FocusService } from '../services/api/focus.service';
import { TaskService } from '../services/api/task.service';
import { CompletionSoundService } from '../services/completion-sound.service';
import { NotificationService } from '../services/notification.service';
import { announceStatusChange } from '../../features/areas/store/area-tasks.store';
import { AreasStore } from '../../features/areas/store/areas.store';
import { parseApiDate } from '../utils/dates';
import { haptic } from '../utils/haptic';
import { apiErrorMessage, isHandledGlobally } from '../utils/http-errors';
import {
  FocusBreak, FocusCycle, addToSeries, readBreak, readCycle, resetSeries, saveBreak, saveCycle, saveFocusArea,
} from '../utils/focus-preferences';

/** Lo que se avisa al llegar al final: de un pomodoro, con sus opciones, o de un descanso. */
export type FocusNotice =
  | { kind: 'focus'; session: FocusSession; breakMinutes: number; longBreak: boolean; taskDone: boolean }
  | { kind: 'break'; rest: FocusBreak };

/** Solo suena si la web vio llegar el final, con este margen: una pestaña oculta se mira cada minuto. */
const NOTICE_MARGIN_MS = 60_000;

/**
 * El pomodoro en curso (sesiones-pomodoro design.md D7). Manda el servidor; aquí se guarda el
 * instante del final según el reloj de este dispositivo, y el intervalo solo repinta: una pestaña
 * frenada o un equipo suspendido no desvían la cuenta. El descanso vive solo en el dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class FocusStore {
  private readonly service = inject(FocusService);
  private readonly tasks = inject(TaskService);
  private readonly areas = inject(AreasStore);
  private readonly sound = inject(CompletionSoundService);
  private readonly notifications = inject(NotificationService);

  private readonly _session = signal<FocusSession | null>(null);
  /** Cuándo llega a cero, en milisegundos; null en pausa. */
  private readonly endsAt = signal<number | null>(null);
  private readonly _rest = signal<FocusBreak | null>(null);
  private readonly _notice = signal<FocusNotice | null>(null);
  private readonly _busy = signal(false);
  private readonly _cycle = signal(readCycle());
  private readonly _request = signal<FocusTarget | null>(null);
  private readonly _spotlight = signal(0);
  private readonly _changes = signal(0);
  private readonly now = signal(Date.now());

  readonly session = this._session.asReadonly();
  readonly rest = this._rest.asReadonly();
  readonly notice = this._notice.asReadonly();
  readonly busy = this._busy.asReadonly();
  readonly cycle = this._cycle.asReadonly();
  /** Con qué hay que abrir el diálogo de empezar; null si está cerrado. */
  readonly request = this._request.asReadonly();
  /** Aumenta cuando hay que llamar la atención sobre el que está en marcha. */
  readonly spotlight = this._spotlight.asReadonly();
  /** Aumenta cuando cambia el tiempo dedicado o una tarea: las páginas se refrescan con él. */
  readonly changes = this._changes.asReadonly();

  /** Segundos que faltan del pomodoro o del descanso. */
  readonly remaining = computed(() => {
    const session = this._session();
    if (session) return this.secondsTo(this.endsAt()) ?? session.remainingSeconds;
    return this.secondsTo(this._rest()?.endsAt ?? null) ?? 0;
  });

  private timer: ReturnType<typeof setInterval> | null = null;
  /** Descarta una lectura que llega después de una acción más nueva. */
  private sequence = 0;
  /** El último intento de empezar: repetirlo igual conserva el identificador. */
  private attempt: { key: string; id: string } | null = null;

  /** Lo llama el armazón de la web al entrar con la sesión iniciada. */
  connect(destroyRef: DestroyRef): void {
    const saved = readBreak();
    if (saved && saved.endsAt > Date.now()) this._rest.set(saved);
    else saveBreak(null);
    this.tickWhileNeeded();
    void this.refresh();

    const visible = () => {
      if (document.visibilityState !== 'visible') return;
      this.tick();
      void this.refresh();
    };
    document.addEventListener('visibilitychange', visible);
    destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', visible);
      this.stopTimer();
    });
  }

  /** Abre el diálogo de empezar o, si ya hay uno en marcha, lo enseña. */
  open(target: FocusTarget): void {
    if (this._session()) this._spotlight.update((n) => n + 1);
    else this._request.set(target);
  }

  closeRequest(): void {
    this._request.set(null);
  }

  setCycle(cycle: FocusCycle): void {
    this._cycle.set(cycle);
    saveCycle(cycle);
  }

  async refresh(): Promise<void> {
    const sequence = ++this.sequence;
    try {
      const session = await firstValueFrom(this.service.current());
      if (sequence !== this.sequence) return;
      const end = this.endsAt();
      // El servidor ya lo da por terminado y aquí falta un instante: que lo cierre el reloj, con su aviso.
      if (!session && end !== null && end - Date.now() < 2_000) return;
      this.show(session);
    } catch {
      // Se sigue con lo que ya se sabía; los errores de red los anuncia el interceptor.
    }
  }

  /** Empieza uno; si falla, el error le llega a quien lo pidió. */
  async start(areaId: string, taskId: string | null, minutes: number): Promise<void> {
    // El navegador solo deja sonar tras un gesto: al terminar ya no habrá ninguno.
    this.sound.prepare();
    const key = `${areaId}|${taskId}|${minutes}`;
    if (this.attempt?.key !== key) this.attempt = { key, id: crypto.randomUUID() };
    try {
      const session = await this.run(() => firstValueFrom(this.service.start({ id: this.attempt!.id, areaId, taskId, minutes })));
      this.attempt = null;
      saveFocusArea(session.areaId);
      this._request.set(null);
      this._notice.set(null);
      this.show(session);
    } catch (err) {
      // Ya hay otro, quizá empezado en otro dispositivo: que se vea.
      if (err instanceof HttpErrorResponse && err.status === 409) void this.refresh();
      throw err;
    }
  }

  async pause(): Promise<void> {
    await this.act((id) => this.service.pause(id), 'No se pudo pausar.');
  }

  async resume(): Promise<void> {
    await this.act((id) => this.service.resume(id), 'No se pudo seguir.');
  }

  async finish(): Promise<void> {
    const session = this._session();
    if (!session || this._busy()) return;
    try {
      const result = await this.run(() => firstValueFrom(this.service.finish(session.id)));
      if (result.complete) {
        this.complete(session, Date.now(), false);
        return;
      }
      this.show(null);
      if (result.saved) this.notifications.success('Pomodoro terminado', `${focusLabel(result.workedSeconds)} guardados`);
      else this.notifications.warn('Pomodoro sin guardar', 'Ha durado menos de 5 minutos.');
    } catch (err) {
      this.report(err, 'No se pudo terminar.');
    }
  }

  /** Descarta el que está en marcha o una sesión terminada. Devuelve si se ha podido. */
  async discard(id: string): Promise<boolean> {
    try {
      await this.run(() => firstValueFrom(this.service.discard(id)));
      if (this._session()?.id === id) this.show(null);
      else this._changes.update((n) => n + 1);
      return true;
    } catch (err) {
      this.report(err, 'No se pudo descartar.');
      return false;
    }
  }

  // ---- Al terminar ----

  /** Otro con lo mismo que el anterior; si su tarea ya está hecha, solo con el elemento. */
  async again(): Promise<void> {
    const notice = this._notice();
    const rest = notice?.kind === 'break' ? notice.rest : this._rest();
    try {
      if (notice?.kind === 'focus') {
        const { session, taskDone } = notice;
        await this.start(session.areaId, taskDone ? null : session.taskId, session.plannedMinutes);
      } else if (rest) {
        await this.start(rest.areaId, rest.taskId, rest.focusMinutes);
      }
    } catch (err) {
      this.report(err, 'No se pudo empezar el pomodoro.');
    }
  }

  takeBreak(): void {
    const notice = this._notice();
    if (notice?.kind !== 'focus') return;
    const { session, breakMinutes, longBreak, taskDone } = notice;
    if (longBreak) resetSeries();
    const rest: FocusBreak = {
      endsAt: Date.now() + breakMinutes * 60_000,
      minutes: breakMinutes,
      long: longBreak,
      areaId: session.areaId,
      taskId: taskDone ? null : session.taskId,
      focusMinutes: session.plannedMinutes,
    };
    this.sound.prepare();
    this._notice.set(null);
    this.setRest(rest);
  }

  skipBreak(): void {
    this.setRest(null);
  }

  dismissNotice(): void {
    this._notice.set(null);
  }

  async completeTask(): Promise<void> {
    const notice = this._notice();
    if (notice?.kind !== 'focus' || !notice.session.taskId) return;
    try {
      const change = await this.run(() => firstValueFrom(this.tasks.setStatus(notice.session.taskId!, 'done')));
      announceStatusChange(this.notifications, change);
      this._notice.update((current) => (current === notice ? { ...notice, taskDone: true } : current));
      this._changes.update((n) => n + 1);
      void this.areas.refreshCounters();
    } catch (err) {
      this.report(err, 'No se pudo marcar la tarea como hecha.');
    }
  }

  /** Al cerrar sesión: el siguiente en este dispositivo no debe ver nada de esto. */
  reset(): void {
    this.sequence++;
    this.attempt = null;
    this._session.set(null);
    this.endsAt.set(null);
    this._notice.set(null);
    this._request.set(null);
    this.setRest(null);
    resetSeries();
  }

  // ---- Interno ----

  private async act(request: (id: string) => ReturnType<FocusService['pause']>, fallback: string): Promise<void> {
    const session = this._session();
    if (!session || this._busy()) return;
    try {
      this.show(await this.run(() => firstValueFrom(request(session.id))));
    } catch (err) {
      this.report(err, fallback);
      // Rechazado: ha cambiado en otro dispositivo o ya ha terminado.
      if (!isHandledGlobally(err)) void this.refresh();
    }
  }

  private async run<T>(action: () => Promise<T>): Promise<T> {
    this.sequence++;
    this._busy.set(true);
    try {
      return await action();
    } finally {
      this._busy.set(false);
    }
  }

  private show(session: FocusSession | null): void {
    const before = this._session();
    const open = session && session.status !== 'finished' ? session : null;
    if (!open && before) this._changes.update((n) => n + 1);
    this._session.set(open);
    this.endsAt.set(open?.status === 'running' ? Date.now() + open.remainingSeconds * 1_000 : null);
    if (open) {
      this.setRest(null);
      this._notice.set(null);
      this._request.set(null);
    }
    this.now.set(Date.now());
    this.tickWhileNeeded();
  }

  private tick(): void {
    this.now.set(Date.now());
    const session = this._session();
    const end = this.endsAt();
    if (session && end !== null && end <= this.now()) this.complete(session, end);

    const rest = this._rest();
    if (rest && rest.endsAt <= this.now()) {
      const seen = this.now() - rest.endsAt <= NOTICE_MARGIN_MS;
      this.setRest(null);
      if (seen) {
        this._notice.set({ kind: 'break', rest });
        this.alert();
      }
    }
  }

  /** Avisa si acaba de llegar el final; si la web no lo vio, solo se recoge. */
  private complete(session: FocusSession, endedAt: number, withSound = true): void {
    const count = addToSeries(session.id, parseApiDate(session.startedAt).getTime(), endedAt);
    this._session.set(null);
    this.endsAt.set(null);
    this._changes.update((n) => n + 1);
    this.tickWhileNeeded();
    if (Date.now() - endedAt > NOTICE_MARGIN_MS) return;
    const { shortBreak, longBreak, every } = this._cycle();
    const long = count % every === 0;
    this._notice.set({ kind: 'focus', session, breakMinutes: long ? longBreak : shortBreak, longBreak: long, taskDone: false });
    if (withSound) this.alert();
  }

  private alert(): void {
    this.sound.play(true);
    haptic('success');
  }

  private setRest(rest: FocusBreak | null): void {
    this._rest.set(rest);
    saveBreak(rest);
    this.now.set(Date.now());
    this.tickWhileNeeded();
  }

  private secondsTo(end: number | null): number | null {
    return end === null ? null : Math.max(0, Math.ceil((end - this.now()) / 1_000));
  }

  private tickWhileNeeded(): void {
    const needed = this.endsAt() !== null || this._rest() !== null;
    if (needed && !this.timer) this.timer = setInterval(() => this.tick(), 1_000);
    if (!needed) this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private report(err: unknown, fallback: string): void {
    if (!isHandledGlobally(err)) this.notifications.error(apiErrorMessage(err, fallback));
  }
}

/** Ejecuta `reload` cada vez que cambia el tiempo dedicado. Llamar en un contexto de inyección. */
export function onFocusChange(reload: () => unknown): void {
  const store = inject(FocusStore);
  let seen = store.changes();
  effect(() => {
    const changes = store.changes();
    if (changes === seen) return;
    seen = changes;
    untracked(() => void reload());
  });
}
