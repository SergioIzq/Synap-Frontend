import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TodaySession, TodayView } from '../../../core/models';
import { buildDayThread, clock } from '../day-thread';

/**
 * El día como un hilo (specs/vista-hoy «Línea de tiempo del día»). Es una sola lista en orden de
 * hora: con sitio, cada elemento se coloca en su punto de la línea; si no, se leen uno bajo otro.
 */
@Component({
  selector: 'app-day-thread',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink],
  styles: [`
    :host { display: block; container-type: inline-size; }
    ol, ul { list-style: none; margin: 0; padding: 0; }

    .all-day { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 1rem; }
    .all-day li { display: flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.8rem; border-radius: var(--synap-radius-pill); background: var(--p-content-background); font-size: var(--synap-text-sm); overflow-wrap: anywhere; min-width: 0; }
    .all-day small { font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .dot { flex: none; width: 0.6rem; height: 0.6rem; border-radius: 50%; background: var(--color, var(--p-text-muted-color)); }

    .hours, .line { display: none; }
    .thread { display: grid; gap: 1rem; padding-left: 1rem; border-left: 3px solid var(--p-content-border-color); }
    .item { min-width: 0; }
    .bar { width: 2.75rem; height: 0.5rem; margin-bottom: 0.35rem; border-radius: var(--synap-radius-pill); background: var(--color, var(--p-text-muted-color)); }
    .reminder .bar { display: flex; align-items: center; justify-content: center; width: 1.5rem; height: 1.5rem; background: var(--p-text-color); color: var(--p-content-background); }
    .reminder .bar i { font-size: var(--synap-text-xs); }
    /* Un hábito es un hueco por rellenar: hueco hasta cumplirlo. */
    .habit .bar { box-sizing: border-box; background: none; border: 2px solid var(--color, var(--p-primary-color)); }
    .habit.done .bar { background: var(--color, var(--p-primary-color)); }
    /* Lo hecho, a rayas: se distingue de lo planificado sin el color. */
    .focus .bar { background: repeating-linear-gradient(-45deg, var(--color, var(--p-primary-color)) 0 5px, transparent 5px 8px); border: 2px solid var(--color, var(--p-primary-color)); box-sizing: border-box; }
    .title button { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: inherit; cursor: pointer; overflow-wrap: anywhere; }
    .title button:hover { text-decoration: underline; }
    .title { display: block; font-size: var(--synap-text-md); font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; }
    .time, .detail { display: block; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); overflow-wrap: anywhere; }
    .detail { font-size: var(--synap-text-xs); }
    .done:not(.focus) .title { color: var(--p-text-muted-color); font-weight: 500; }
    .done:not(.focus) .bar { opacity: 0.45; }
    .now { margin-left: calc(-1rem - 3px); padding-left: 1rem; border-left: 3px solid var(--synap-now); font-size: var(--synap-text-sm); font-weight: 700; line-height: 1.2; color: var(--synap-now); }
    .more { margin: 0.75rem 0 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

    @container (min-width: 860px) {
      .wrap { position: relative; padding-top: 3rem; }
      .hours { display: block; position: absolute; inset: 1.4rem 0 auto; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
      .hours span { position: absolute; transform: translateX(-50%); }
      .hours span:first-child { transform: none; }
      .hours span:last-child { transform: translateX(-100%); }
      .line { display: block; position: absolute; top: calc(3rem + 8px); left: 0; right: 0; height: 3px; border-radius: 3px; background: var(--p-content-border-color); }
      .line.past { right: auto; background: var(--p-text-color); }

      /* Cada carril es una fila del grid: su alto sale del título más largo. */
      .thread { grid-template-columns: minmax(0, 1fr); gap: 0.9rem 0; padding: 0; border: 0; }
      .item { position: relative; grid-column: 1; grid-row: var(--lane); width: var(--width); margin-left: var(--left); padding-right: 0.75rem; }
      .bar { width: calc((100% + 0.75rem) * var(--bar-width)); min-width: 0.6rem; height: 19px; margin: 0 0 0.5rem calc((100% + 0.75rem) * var(--bar-left)); }
      /* Pegado al final del día: el texto acompaña a la barra. */
      .item.end { padding-right: 0; text-align: right; }
      .end .bar { width: calc(100% * var(--bar-width)); margin-left: calc(100% * var(--bar-left)); }
      .reminder .bar { width: 1.5rem; margin-top: -3px; height: 25px; max-width: none; }
      .reminder.tail .bar { transform: translateX(-100%); }
      .now { position: absolute; top: 0; left: var(--left); height: calc(3rem + 19px); margin: 0; padding-left: 0.5rem; pointer-events: none; }
      .now.tail { transform: translateX(-100%); padding: 0 0.5rem 0 0; border-left: 0; border-right: 3px solid var(--synap-now); }
    }
  `],
  template: `
    @if (thread().allDay.length) {
      <ul class="all-day" aria-label="Todo el día">
        @for (event of thread().allDay; track $index) {
          <li [style.--color]="event.calendarColor">
            <span class="dot" aria-hidden="true"></span>
            <span>{{ event.title || '(sin título)' }} <small>Todo el día{{ event.calendarName ? ', ' + event.calendarName : '' }}{{ event.location ? ', ' + event.location : '' }}</small></span>
          </li>
        }
      </ul>
    }

    @if (thread().items.length) {
      <div class="wrap">
        <div class="hours" aria-hidden="true">
          @for (hour of thread().hours; track hour.label) { <span [style.left.%]="hour.left" [style.visibility]="nearNow(hour.left) ? 'hidden' : null">{{ hour.label }}</span> }
        </div>
        <div class="line"></div>
        @if (thread().now; as past) { <div class="line past" [style.width.%]="past"></div> }

        <ol class="thread" aria-label="Eventos, recordatorios, hábitos y pomodoros de hoy">
          @for (item of thread().items; track $index) {
            @if ($index === nowIndex()) { <ng-container [ngTemplateOutlet]="nowMark" /> }
            <li class="item" [class.reminder]="item.kind === 'reminder'" [class.habit]="item.kind === 'habit'" [class.focus]="item.kind === 'focus'" [class.done]="item.done" [class.end]="item.barLeft > 1" [class.tail]="item.barLeft > 80"
              [style.--color]="item.color" [style.--lane]="item.lane + 1" [style.--left]="item.left + '%'" [style.--width]="item.width + '%'"
              [style.--bar-left]="item.barLeft / 100" [style.--bar-width]="item.barWidth / 100">
              <div class="bar" aria-hidden="true">@if (item.kind === 'reminder') { <i class="pi pi-bell"></i> }</div>
              <strong class="title">@if (item.sessions; as sessions) {<button type="button" aria-haspopup="dialog" (click)="openSessions.emit(sessions)">{{ item.title }}</button>} @else {{{ item.title }}}</strong>
              <span class="time">{{ prefix[item.kind] }}{{ item.time }}@if (item.done) { @if (item.kind === 'habit') {, cumplido} @else if (item.kind !== 'focus') { <span class="sr-only">, terminado</span> } }</span>
              @for (detail of item.details; track $index) { <span class="detail">{{ detail }}</span> }
            </li>
          }
          @if (nowIndex() === thread().items.length) { <ng-container [ngTemplateOutlet]="nowMark" /> }
        </ol>
      </div>
    }

    @if (moreEvents() > 0) {
      <p class="more">Y {{ moreEvents() }} {{ moreEvents() === 1 ? 'evento' : 'eventos' }} más en <a routerLink="/app/calendar">Calendario</a></p>
    }
    @if (moreReminders() > 0) {
      <p class="more">Y {{ moreReminders() }} {{ moreReminders() === 1 ? 'recordatorio' : 'recordatorios' }} más en <a routerLink="/app/reminders">Recordatorios</a></p>
    }

    @if (moreSessions() > 0) {
      <p class="more">Y {{ moreSessions() }} {{ moreSessions() === 1 ? 'pomodoro' : 'pomodoros' }} más</p>
    }

    <ng-template #nowMark>
      <li class="now" [class.tail]="thread().now! > 90" [style.--left]="thread().now + '%'"><span class="sr-only">Ahora, </span>{{ nowLabel() }}</li>
    </ng-template>
  `,
})
export class DayThreadComponent {
  readonly view = input.required<TodayView>();
  readonly now = input.required<Date>();

  /** Pulsar un pomodoro, o varios agrupados, para ver su detalle. */
  readonly openSessions = output<TodaySession[]>();

  /** Lo distingue también sin ver el color ni la forma. */
  protected readonly prefix = { event: '', reminder: 'Aviso a las ', habit: 'Hábito, ', focus: 'Hecho, ' };

  protected readonly thread = computed(() => {
    const view = this.view();
    return buildDayThread(view.events.items, view.reminders.items, view.habits?.items ?? [], view.date, this.now(), view.sessions?.items);
  });

  /** Antes de qué elemento va la hora actual en la lista; -1 si la vista es de otro día. */
  protected readonly nowIndex = computed(() => {
    const { items, now } = this.thread();
    if (now === null) return -1;
    const next = items.findIndex((item) => item.start > this.now().getTime());
    return next < 0 ? items.length : next;
  });

  /** La marca de hora que taparía la línea de la hora actual. */
  protected nearNow(left: number): boolean {
    const now = this.thread().now;
    return now !== null && Math.abs(now - left) < 1.5;
  }

  protected readonly nowLabel = computed(() => clock(this.now()));
  protected readonly moreEvents = computed(() => this.view().events.total - this.view().events.items.length);
  protected readonly moreSessions = computed(() => (this.view().sessions?.total ?? 0) - (this.view().sessions?.items.length ?? 0));
  protected readonly moreReminders = computed(() => this.view().reminders.total - this.view().reminders.items.length);
}
