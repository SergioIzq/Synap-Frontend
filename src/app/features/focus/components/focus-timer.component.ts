import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { areaTone, countdown } from '../../../core/models';
import { FocusStore } from '../../../core/stores/focus.store';

/**
 * El pomodoro en curso, el descanso o el aviso de que han terminado (specs/sesiones-pomodoro
 * «Temporizador visible», «Al terminar un pomodoro» y «Descansos»). Va en el flujo del armazón,
 * encima del contenido, así que no tapa nada.
 */
@Component({
  selector: 'app-focus-timer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, RouterLink],
  styles: [`
    :host { display: block; flex-shrink: 0; }
    .bar {
      position: relative; display: flex; align-items: center; gap: 0.25rem 0.9rem; min-height: 3.5rem; padding: 0.4rem 2rem;
      background: var(--p-content-background); border-bottom: 1px solid var(--p-content-border-color); --tone: var(--color, var(--p-primary-color));
    }
    .bar:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -3px; }
    .time { flex: none; min-width: 4.2rem; font-size: var(--synap-text-xl); font-weight: 800; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }
    .what { flex: 1; min-width: 0; line-height: 1.3; }
    .what strong, .what small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .what strong { font-size: var(--synap-text-md); }
    .what a { color: inherit; text-decoration: none; }
    .what a:hover { text-decoration: underline; }
    .what small { font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .actions { display: flex; align-items: center; gap: 0.25rem; }
    .progress { position: absolute; left: 0; bottom: -1px; height: 3px; background: var(--tone); transition: width 1s linear; }
    .paused .progress { opacity: 0.4; }
    .notice { background: color-mix(in srgb, var(--p-primary-color) 14%, var(--p-content-background)); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .spot { animation: spot 0.9s ease-out; }
    @keyframes spot { 30% { background: color-mix(in srgb, var(--p-primary-color) 30%, var(--p-content-background)); } }
    @media (prefers-reduced-motion: reduce) { .spot { animation: none; } .progress { transition: none; } }
    @media (max-width: 767px) {
      .bar { padding: 0.4rem 1rem; gap: 0.25rem 0.6rem; }
      .time { min-width: 3.9rem; }
      .notice { flex-wrap: wrap; }
      .notice .what { flex-basis: calc(100% - 3.5rem); }
      .notice .what strong, .notice .what small { white-space: normal; }
      .notice .actions { flex-wrap: wrap; }
      .notice .close { position: absolute; top: 0.3rem; right: 0.6rem; }
    }
  `],
  template: `
    <p class="sr-only" role="status">{{ announcement() }}</p>

    @if (store.session(); as session) {
      <section #bar class="bar" tabindex="-1" aria-label="Pomodoro en curso" [class.paused]="session.status === 'paused'" [class.spot]="spot()"
        [style.--color]="tone(session.areaColor)" (animationend)="spot.set(false)">
        <span class="time" role="timer"><span class="sr-only">Quedan </span>{{ time() }}</span>
        <div class="what">
          <strong><a [routerLink]="session.taskId ? ['/app/tareas', session.taskId] : ['/app/ambitos', session.areaId]">{{ session.taskTitle || session.areaName }}</a></strong>
          <small>@if (session.status === 'paused') {En pausa} @else {Pomodoro de {{ session.plannedMinutes }} min}@if (session.taskTitle) {, {{ session.areaName }}}</small>
        </div>
        <div class="actions">
          @if (session.status === 'paused') {
            <p-button icon="pi pi-play" size="small" [rounded]="true" ariaLabel="Seguir" title="Seguir" [disabled]="store.busy()" (onClick)="store.resume()" />
          } @else {
            <p-button icon="pi pi-pause" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Pausar" title="Pausar" [disabled]="store.busy()" (onClick)="store.pause()" />
          }
          <p-button icon="pi pi-check" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Terminar ya" title="Terminar ya" [disabled]="store.busy()" (onClick)="store.finish()" />
          <p-button icon="pi pi-trash" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Descartar" title="Descartar" [disabled]="store.busy()" (onClick)="confirmDiscard(session.id)" />
        </div>
        <span class="progress" aria-hidden="true" [style.width.%]="progress()"></span>
      </section>
    } @else if (store.notice(); as notice) {
      <section class="bar notice" [attr.aria-label]="notice.kind === 'focus' ? 'Pomodoro terminado' : 'Descanso terminado'">
        @if (notice.kind === 'focus') {
          <div class="what">
            <strong>Pomodoro terminado</strong>
            <small>{{ notice.session.plannedMinutes }} min en {{ notice.session.taskTitle || notice.session.areaName }}</small>
          </div>
          <div class="actions">
            <p-button [label]="(notice.longBreak ? 'Descanso largo, ' : 'Descansar ') + notice.breakMinutes + ' min'" size="small" (onClick)="store.takeBreak()" />
            <p-button label="Empezar otro" size="small" severity="secondary" [outlined]="true" [disabled]="store.busy()" (onClick)="store.again()" />
            @if (notice.taskDone) {
              <small>Tarea hecha</small>
            } @else if (notice.session.taskId) {
              <p-button label="Marcar tarea como hecha" size="small" severity="secondary" [outlined]="true" [disabled]="store.busy()" (onClick)="store.completeTask()" />
            }
          </div>
        } @else {
          <div class="what"><strong>Descanso terminado</strong><small>¿Seguimos?</small></div>
          <div class="actions">
            <p-button label="Empezar otro" size="small" [disabled]="store.busy()" (onClick)="store.again()" />
          </div>
        }
        <p-button class="close" icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Cerrar aviso" (onClick)="store.dismissNotice()" />
      </section>
    } @else if (store.rest(); as rest) {
      <section class="bar" aria-label="Descanso">
        <span class="time" role="timer"><span class="sr-only">Quedan </span>{{ time() }}</span>
        <div class="what"><strong>{{ rest.long ? 'Descanso largo' : 'Descanso' }}</strong></div>
        <div class="actions">
          <p-button label="Saltar" size="small" severity="secondary" [text]="true" (onClick)="store.skipBreak()" />
          <p-button label="Empezar otro" size="small" severity="secondary" [outlined]="true" [disabled]="store.busy()" (onClick)="store.again()" />
        </div>
        <span class="progress" aria-hidden="true" [style.width.%]="progress()"></span>
      </section>
    }
  `,
})
export class FocusTimerComponent {
  protected readonly store = inject(FocusStore);
  private readonly confirmation = inject(ConfirmationService);
  private readonly title = inject(Title);
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');

  protected readonly tone = areaTone;
  protected readonly spot = signal(false);
  protected readonly time = computed(() => countdown(this.store.remaining()));

  protected readonly progress = computed(() => {
    const total = (this.store.session()?.plannedMinutes ?? this.store.rest()?.minutes ?? 1) * 60;
    return Math.min(100, Math.max(0, (1 - this.store.remaining() / total) * 100));
  });

  /** Solo los cambios, nunca cada segundo. */
  protected readonly announcement = computed(() => {
    const session = this.store.session();
    if (session) return session.status === 'paused' ? 'Pomodoro en pausa' : 'Pomodoro en marcha';
    const notice = this.store.notice();
    if (notice) return notice.kind === 'focus' ? 'Pomodoro terminado' : 'Descanso terminado';
    return this.store.rest() ? 'Descanso en marcha' : '';
  });

  constructor() {
    const original = this.title.getTitle();
    effect(() => {
      const session = this.store.session();
      if (session) this.title.setTitle(`${this.time()} ${session.status === 'paused' ? 'En pausa' : session.taskTitle || session.areaName}`);
      else if (this.store.rest()) this.title.setTitle(`${this.time()} Descanso`);
      else this.title.setTitle(original);
    });
    inject(DestroyRef).onDestroy(() => this.title.setTitle(original));

    // «Empezar» con uno en marcha: en lugar del diálogo se señala este.
    let seen = this.store.spotlight();
    effect(() => {
      const spotlight = this.store.spotlight();
      if (spotlight === seen) return;
      seen = spotlight;
      untracked(() => {
        this.spot.set(true);
        this.bar()?.nativeElement.focus();
      });
    });
  }

  protected confirmDiscard(id: string): void {
    this.confirmation.confirm({
      header: 'Descartar pomodoro',
      message: 'El tiempo de este pomodoro no se guardará. ¿Continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Descartar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.store.discard(id),
    });
  }
}
