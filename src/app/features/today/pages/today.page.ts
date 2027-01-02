import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { TodayService } from '../../../core/services/api/today.service';
import {
  TodayMoney,
  TodaySection,
  TodayTask,
  areaTone,
  areaIconClass,
  describeRecurrence,
  durationLabel,
  formatDueDate,
  habitTimeLabel,
  hasMoney,
} from '../../../core/models';
import { AreasStore } from '../../areas/store/areas.store';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';
import { DayThreadComponent } from '../components/day-thread.component';
import { FocusStore, onFocusChange } from '../../../core/stores/focus.store';
import { FocusSessionsDialogComponent } from '../components/focus-sessions-dialog.component';
import { TodayMoneyComponent } from '../components/today-money.component';
import { calendarStaleNotice, daySummary, localDay } from '../day-thread';
import { TodayStore } from '../store/today.store';

interface TaskSectionView {
  key: 'overdue' | 'dueToday' | 'inProgress';
  title: string;
  section: TodaySection<TodayTask>;
}

/**
 * La página «Hoy» (specs/vista-hoy «Página Hoy como inicio»): el día en una línea de tiempo y,
 * debajo, las tareas (vencidas, vencen hoy, en curso), los hábitos y la nota rescatada, omitiendo las
 * secciones vacías. Las acciones rápidas recargan la vista sin recargar la página.
 */
@Component({
  selector: 'app-today-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DayThreadComponent, FocusSessionsDialogComponent, MessageModule, PageHeaderComponent, RouterLink, SkeletonModule, TodayMoneyComponent],
  styles: [`
    :host { display: block; container-type: inline-size; }
    .page { display: flex; flex-direction: column; gap: 1.25rem; }
    ul { list-style: none; margin: 0; padding: 0; }
    h2 { margin: 0 0 0.4rem; font-size: var(--synap-text-lg); font-weight: 700; letter-spacing: -0.015em; }

    .areas { display: flex; gap: 0.4rem; max-width: 100%; margin: -3px; padding: 3px; overflow-x: auto; scrollbar-width: none; }
    .area {
      flex: none; display: flex; align-items: center; gap: 0.45rem; min-height: 2.25rem; padding: 0 0.85rem; border: 0;
      border-radius: var(--synap-radius-pill); background: var(--p-content-background); color: var(--p-text-color);
      font: inherit; font-size: var(--synap-text-sm); white-space: nowrap; cursor: pointer;
    }
    .area:hover { background: var(--p-content-hover-background); }
    .area[aria-pressed='true'] { background: var(--p-text-color); color: var(--synap-page-bg); }
    .dot { width: 0.6rem; height: 0.6rem; border-radius: 50%; background: var(--color, var(--p-text-muted-color)); }
    .area[aria-pressed='true'] .dot { background: currentColor; }

    app-day-thread { margin: 0.5rem 0 0.75rem; }

    .columns { display: grid; gap: 1.75rem; align-items: start; }
    .tasks { display: flex; flex-direction: column; gap: 1.6rem; padding: 1.25rem 1.4rem; border-radius: var(--synap-radius-card); background: var(--p-content-background); }
    .side { display: grid; gap: 1.75rem; }

    .task { display: flex; align-items: flex-start; gap: 0.8rem; padding: 0.7rem 0; border-top: 1px solid var(--p-content-border-color); --tone: var(--color, var(--p-text-muted-color)); }
    .task:first-child { border-top: 0; }
    .check {
      flex: none; display: grid; place-items: center; width: 1.5rem; height: 1.5rem; margin-top: 0.05rem; padding: 0; position: relative;
      border: 2.5px solid var(--tone); border-radius: 50%; background: none; color: transparent; cursor: pointer;
      i { font-size: var(--synap-text-xs); }
      /* La zona que se pulsa es mayor que el círculo. */
      &::after { content: ''; position: absolute; inset: -0.65rem; }
      &:hover:enabled { background: color-mix(in srgb, var(--tone) 18%, transparent); color: var(--tone); }
      &:disabled { cursor: default; }
    }
    .task.done .check { background: var(--tone); color: var(--p-content-background); }
    .body { flex: 1; min-width: 0; }
    .title { color: inherit; font-size: var(--synap-text-md); font-weight: 600; line-height: 1.4; text-decoration: none; overflow-wrap: anywhere; }
    a.title:hover { text-decoration: underline; }
    .task.done .title { color: var(--p-text-muted-color); text-decoration: line-through; }
    .meta { display: flex; flex-wrap: wrap; gap: 0 0.85rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .meta .where { color: var(--tone); font-weight: 600; }
    .meta .late, .meta .high { color: var(--synap-overdue); font-weight: 600; }
    .tomorrow { flex: none; }
    @media (hover: hover) {
      .tomorrow { opacity: 0; }
      .task:hover .tomorrow, .task:focus-within .tomorrow { opacity: 1; }
    }

    .habit { display: flex; align-items: center; gap: 0.8rem; width: 100%; padding: 0.45rem 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; --tone: var(--color, var(--p-primary-color)); }
    .habit:disabled { cursor: progress; }
    .ring { flex: none; display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border: 2.5px solid var(--tone); border-radius: 50%; color: var(--tone); }
    .habit[aria-checked='true'] .ring { background: var(--tone); color: var(--synap-page-bg); }
    .habit strong { display: block; font-weight: 600; overflow-wrap: anywhere; }
    .habit small { font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }

    .note { padding: 1.25rem 1.4rem; border-radius: var(--synap-radius-card); background: color-mix(in srgb, var(--p-primary-color) 14%, var(--p-content-background)); }
    .note h2 { font-size: var(--synap-text-sm); font-weight: 500; }
    .note a { color: inherit; }
    .note .title { font-size: var(--synap-text-lg); font-weight: 700; }
    .note p { margin: 0.4rem 0 0; font-size: var(--synap-text-sm); }

    .more { margin: 0.5rem 0 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }

    @container (min-width: 900px) {
      .columns.both { grid-template-columns: minmax(0, 1fr) 20rem; }
      .columns.both .side { padding-top: 1.25rem; }
      .columns:not(.both) .side { grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr)); align-items: start; }
    }
    @media (max-width: 767px) {
      .tasks { padding: 1rem; }
      .task { flex-wrap: wrap; }
      .task .body { flex-basis: calc(100% - 2.3rem); }
      .tomorrow { margin: 0 0 0 1.7rem; }
    }
  `],
  template: `
    <div class="page">
      <app-page-header [heading]="heading()" [intro]="summary()">
        <div class="areas" role="group" aria-label="Ámbito">
          <button type="button" class="area" [attr.aria-pressed]="!store.area()" (click)="setArea(null)">Todos</button>
          @for (root of areas.roots(); track root.id) {
            <button type="button" class="area" [attr.aria-pressed]="store.area() === root.id" [style.--color]="tone(root.effectiveColor)" (click)="setArea(root.id)">
              <span class="dot" aria-hidden="true"></span>{{ root.name }}
            </button>
          }
        </div>
        <p-button label="Pomodoro" icon="pi pi-play" size="small" severity="secondary" [outlined]="true" ariaLabel="Empezar un pomodoro" (onClick)="startFocus()" />
        <p-button label="Planificar" icon="pi pi-calendar-clock" size="small" routerLink="/app/hoy/planificar" />
      </app-page-header>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.view() && store.loading()) {
        <p-skeleton height="7rem" />
        <p-skeleton height="16rem" />
      } @else if (store.view(); as view) {
        @if (view.calendar?.isStale) {
          <p-message severity="warn" size="small" styleClass="w-full"><span>{{ staleNotice() }}</span></p-message>
        }
        @if (store.empty()) {
          <div class="empty-block">
            <i class="pi pi-sun" aria-hidden="true"></i>
            <h2>No hay nada pendiente para hoy</h2>
          </div>
          @if (visibleMoney(); as money) { <app-today-money [money]="money" /> }
        } @else {
          @if (view.events.total || view.reminders.total || hasTimedHabits() || view.sessions?.total) {
            <app-day-thread [view]="view" [now]="now()" (openSessions)="sessionsDialog.open($event)" />
            <app-focus-sessions-dialog #sessionsDialog [all]="view.sessions?.items ?? []" />
          }

          <div class="columns" [class.both]="taskSections().length && hasSide()">
            @if (taskSections().length) {
              <div class="tasks">
                @for (block of taskSections(); track block.key) {
                  <section [attr.aria-labelledby]="'today-' + block.key">
                    <h2 [id]="'today-' + block.key">{{ block.title }}</h2>
                    <ul>
                      @for (task of block.section.items; track task.id) {
                        <li class="task" [class.done]="task.status === 'done'" [style.--color]="tone(task.areaColor)">
                          <button type="button" class="check" [attr.aria-label]="(task.status === 'done' ? 'Hecha: ' : 'Completar: ') + task.title" title="Completar"
                            [disabled]="task.status === 'done' || store.busy().has(task.id)" (click)="store.complete(task.id)">
                            <i class="pi pi-check" aria-hidden="true"></i>
                          </button>
                          <div class="body">
                            <a class="title" [routerLink]="['/app/tareas', task.id]">{{ task.title }}</a>
                            <div class="meta">
                              <span class="where">{{ task.areaName }}</span>
                              @if (!store.area() && task.rootAreaName !== task.areaName) { <span>{{ task.rootAreaName }}</span> }
                              @if (block.key === 'overdue' && task.dueDate) { <span class="late">Vencía el {{ due(task.dueDate) }}</span> }
                              @if (block.key === 'inProgress' && task.dueDate) { <span>Vence el {{ due(task.dueDate) }}</span> }
                              @if (task.priority === 'high') { <span class="high">Prioridad alta</span> }
                              @if (task.checklistTotal) { <span>{{ task.checklistDone }} de {{ task.checklistTotal }} pasos</span> }
                              @if (task.estimatedMinutes) { <span>{{ duration(task.estimatedMinutes) }}</span> }
                              @if (task.recurrence) { <span>{{ ruleOf(task.recurrence) }}</span> }
                            </div>
                          </div>
                          @if (task.status !== 'done' && (block.key !== 'inProgress' || !task.dueDate)) {
                            <p-button class="tomorrow" label="Para mañana" size="small" severity="secondary" [text]="true"
                              [ariaLabel]="'Para mañana: ' + task.title" [disabled]="store.busy().has(task.id)" (onClick)="store.postpone(task.id)" />
                          }
                        </li>
                      }
                    </ul>
                    @if (block.section.total > block.section.items.length) {
                      <p class="more">Y {{ block.section.total - block.section.items.length }} más</p>
                    }
                  </section>
                }
              </div>
            }

            @if (hasSide()) {
              <div class="side">
                @if (visibleMoney(); as money) { <app-today-money [money]="money" /> }

                @if (view.habits?.total) {
                  <section aria-labelledby="today-habits">
                    <h2 id="today-habits">Hábitos</h2>
                    <ul>
                      @for (habit of view.habits!.items; track habit.id) {
                        <li>
                          <button type="button" class="habit" role="checkbox" [attr.aria-checked]="habit.doneToday" [style.--color]="tone(habit.color)"
                            [disabled]="store.busy().has(habit.id)" (click)="store.toggleHabit(habit.id, !habit.doneToday)">
                            <span class="ring"><i [class]="habit.doneToday ? 'pi pi-check' : habitIcon(habit.icon)" aria-hidden="true"></i></span>
                            <span><strong>{{ habit.name }}</strong><small>@if (habitTime(habit); as time) {{{ time }} · }{{ streak(habit.currentStreak) }}</small></span>
                          </button>
                        </li>
                      }
                    </ul>
                    @if (view.habits!.total > view.habits!.items.length) {
                      <p class="more">Y {{ view.habits!.total - view.habits!.items.length }} más en <a routerLink="/app/habitos">Hábitos</a></p>
                    }
                  </section>
                }

                @if (view.resurfacedNote; as note) {
                  <section class="note" aria-labelledby="today-note">
                    <h2 id="today-note">Para recordar</h2>
                    <a class="title" [routerLink]="['/app/notes', note.id]">{{ note.title || 'Nota sin título' }}</a>
                    <p>
                      No la tocas desde hace {{ note.dormantForDays }} días y tiene que ver con
                      <a [routerLink]="['/app/notes', note.anchorId]">{{ note.anchorTitle || 'una nota reciente' }}</a>.
                    </p>
                  </section>
                }
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class TodayPage implements OnInit {
  protected readonly store = inject(TodayStore);
  protected readonly areas = inject(AreasStore);
  protected readonly duration = durationLabel;
  /** Avanza cada minuto y al volver a la pestaña, que en segundo plano frena los temporizadores. */
  protected readonly now = signal(new Date());

  private readonly service = inject(TodayService);
  /** Los avisos de Kash. Viven en la página, no en el store: al salir de «Hoy» no queda copia. */
  private readonly money = signal<TodayMoney | null>(null);
  /** El dinero no es de ningún ámbito: con filtro no se enseña, igual que los hábitos. */
  protected readonly visibleMoney = computed(() => {
    const money = this.money();
    return !this.store.area() && hasMoney(money) ? money : null;
  });

  private readonly focus = inject(FocusStore);

  constructor() {
    onFocusChange(() => this.store.load());
    // Al entrar y al quitar el filtro, también cuando lo quita el store porque el ámbito ya no existe.
    effect(() => {
      if (!this.store.area() && !untracked(this.money)) void this.loadMoney();
    });
    onPullToRefresh(async () => {
      void this.loadMoney();
      await this.store.load();
    });
    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      const before = this.now();
      this.now.set(new Date());
      if (localDay(before) !== localDay(this.now())) {
        void this.store.load();
        void this.loadMoney();
      }
    };
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    });
  }

  /** Vencidas, vencen hoy y en curso, sin las vacías. */
  protected readonly taskSections = computed<TaskSectionView[]>(() => {
    const view = this.store.view();
    if (!view) return [];
    const sections: TaskSectionView[] = [
      { key: 'overdue', title: 'Vencidas', section: view.overdue },
      { key: 'dueToday', title: 'Vencen hoy', section: view.dueToday },
      { key: 'inProgress', title: 'En curso', section: view.inProgress },
    ];
    return sections.filter((block) => block.section.total > 0);
  });

  protected readonly hasSide = computed(() => {
    const view = this.store.view();
    return !!view && (!!view.habits?.total || !!view.resurfacedNote || !!this.visibleMoney());
  });

  /** «Martes 22 de diciembre». */
  protected readonly heading = computed(() => {
    const day = this.store.view()?.date;
    const date = day ? new Date(`${day}T00:00:00`) : this.now();
    const text = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  });

  protected readonly summary = computed(() => {
    const view = this.store.view();
    return view ? daySummary(view, this.now()) : '';
  });

  protected readonly staleNotice = computed(() => calendarStaleNotice(this.store.view()?.calendar ?? null));

  protected readonly hasTimedHabits = computed(() => !!this.store.view()?.habits?.items.some((habit) => habit.startTime));
  protected readonly habitTime = habitTimeLabel;

  protected habitIcon(icon: string | null): string {
    return icon ? areaIconClass(icon) : 'pi pi-check-circle';
  }

  protected streak(days: number): string {
    return days === 0 ? 'Sin racha' : days === 1 ? '1 día seguido' : `${days} días seguidos`;
  }

  async ngOnInit(): Promise<void> {
    // Se pide al entrar: tras cerrar sesión y entrar con otra cuenta, la vista anterior no vale.
    await Promise.all([this.store.load(), this.areas.ensureLoaded()]);
  }

  /** Sin esperarla ni avisar si falla: que Synap no conteste ya lo dice la vista. */
  private async loadMoney(): Promise<void> {
    if (this.store.area()) return;
    try {
      this.money.set(await firstValueFrom(this.service.money()));
    } catch {
      this.money.set(null);
    }
  }

  /** Con el ámbito del filtro; sin él, el diálogo propone el último usado. */
  protected startFocus(): void {
    this.focus.open({ areaId: this.store.area() });
  }

  protected async setArea(id: string | null): Promise<void> {
    await this.store.setArea(id);
  }

  protected tone(color: string | null): string | null {
    return areaTone(color);
  }

  protected due(day: string): string {
    return formatDueDate(day);
  }

  protected ruleOf(recurrence: string): string {
    return describeRecurrence(recurrence);
  }
}
