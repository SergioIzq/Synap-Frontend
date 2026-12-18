import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import {
  TASK_PRIORITY_LABELS,
  TodayEvent,
  TodaySection,
  TodayTask,
  areaHex,
  areaIconClass,
  describeRecurrence,
  formatDueDate,
} from '../../../core/models';
import { formatDateTime, parseApiDate } from '../../../core/utils/dates';
import { AreasStore } from '../../areas/store/areas.store';
import { TodayStore } from '../store/today.store';

interface TaskSectionView {
  key: 'overdue' | 'dueToday' | 'inProgress';
  title: string;
  section: TodaySection<TodayTask>;
}

/**
 * La página «Hoy» (specs/vista-hoy «Página Hoy como inicio»): lo que toca en el día local, en el
 * orden vencidas, eventos, vencen hoy, en curso, recordatorios y nota rescatada, omitiendo las
 * secciones vacías. Las acciones rápidas recargan la vista sin recargar la página.
 */
@Component({
  selector: 'app-today-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, CheckboxModule, FormsModule, MessageModule, NgTemplateOutlet, RouterLink, SelectModule, SkeletonModule],
  styles: [`
    .page { padding: 1rem; display: flex; flex-direction: column; gap: 1rem; max-width: 52rem; }
    .habit { gap: 0.6rem; }
    .habit label { cursor: pointer; }
    .habit.done label { color: var(--p-text-muted-color); text-decoration: line-through; }
    .streak { font-size: 0.8rem; color: var(--p-text-muted-color); white-space: nowrap; }

    .head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 0.75rem; }
    h2 { margin: 0; font-size: 1.35rem; }
    .date { margin: 0.15rem 0 0; font-size: 0.9rem; color: var(--p-text-muted-color); text-transform: capitalize; }

    section { display: flex; flex-direction: column; gap: 0.45rem; }
    h3 {
      margin: 0;
      font-size: 0.8rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--p-text-muted-color);
    }
    h3.danger { color: var(--p-red-500, #ef4444); }

    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }

    .row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--p-border-radius, 6px);
      background: var(--p-content-background);
    }

    .row .body { flex: 1; min-width: 0; }
    .row .title { margin: 0; font-size: 0.95rem; line-height: 1.4; overflow-wrap: anywhere; }
    .row.done .title { text-decoration: line-through; color: var(--p-text-muted-color); }
    .row a.title { color: inherit; text-decoration: none; }
    .row a.title:hover { text-decoration: underline; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.2rem; font-size: 0.78rem; color: var(--p-text-muted-color); }
    .dot { display: inline-block; width: 0.6rem; height: 0.6rem; border-radius: 50%; margin-right: 0.3rem; background: var(--p-text-muted-color); }
    .time { flex-shrink: 0; width: 5.5rem; font-size: 0.85rem; font-variant-numeric: tabular-nums; }
    .actions { display: flex; flex-shrink: 0; }
    .more { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color); }

    .empty {
      padding: 2rem 1rem;
      text-align: center;
      color: var(--p-text-muted-color);
      border: 1px dashed var(--p-content-border-color);
      border-radius: var(--p-border-radius, 6px);
    }
    .empty i { font-size: 1.6rem; display: block; margin-bottom: 0.5rem; }
    .empty p { margin: 0; }

    @media (max-width: 767px) {
      .time { width: 4.25rem; }
      .head .area { width: 100%; }
    }
  `],
  template: `
    <div class="page">
      <div class="head">
        <div>
          <h2>Hoy</h2>
          <p class="date">{{ longDate() }}</p>
        </div>
        <p-select
          class="area"
          [options]="areaOptions()"
          optionLabel="label"
          optionValue="value"
          size="small"
          [ngModel]="store.area() ?? ''"
          (ngModelChange)="setArea($event)"
          ariaLabel="Ámbito"
        />
      </div>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.view() && store.loading()) {
        <p-skeleton height="3rem" />
        <p-skeleton height="3rem" />
        <p-skeleton height="3rem" />
      } @else if (store.view(); as view) {
        @if (store.empty()) {
          <div class="empty">
            <i class="pi pi-sun"></i>
            <p>No hay nada pendiente para hoy.</p>
          </div>
        } @else {
          @for (block of taskSections().slice(0, 1); track block.key) {
            @if (block.section.total) {
              <ng-container [ngTemplateOutlet]="tasks" [ngTemplateOutletContext]="{ $implicit: block }" />
            }
          }

          @if (view.events.total) {
            <section aria-labelledby="today-events">
              <h3 id="today-events">Eventos ({{ view.events.total }})</h3>
              @if (view.calendar?.isStale) {
                <p-message severity="warn" size="small" styleClass="w-full">
                  <span>{{ staleNotice() }}</span>
                </p-message>
              }
              <ul>
                @for (event of view.events.items; track $index) {
                  <li class="row">
                    <span class="time">{{ eventTime(event) }}</span>
                    <div class="body">
                      <p class="title">{{ event.title || '(sin título)' }}</p>
                      <div class="meta">
                        @if (event.calendarName) {
                          <span><span class="dot" [style.background]="event.calendarColor"></span>{{ event.calendarName }}</span>
                        }
                        @if (event.areaName && !store.area()) {
                          <span>{{ event.areaName }}</span>
                        }
                        @if (event.location) {
                          <span><i class="pi pi-map-marker" style="font-size: 0.7rem"></i> {{ event.location }}</span>
                        }
                      </div>
                    </div>
                  </li>
                }
              </ul>
              @if (view.events.total > view.events.items.length) {
                <p class="more">… y {{ view.events.total - view.events.items.length }} más en <a routerLink="/app/calendar">Calendario</a></p>
              }
            </section>
          }

          @for (block of taskSections().slice(1, 2); track block.key) {
            @if (block.section.total) {
              <ng-container [ngTemplateOutlet]="tasks" [ngTemplateOutletContext]="{ $implicit: block }" />
            }
          }

          @if (view.habits?.total) {
            <section aria-labelledby="today-habits">
              <h3 id="today-habits">Hábitos ({{ view.habits!.total }})</h3>
              <ul>
                @for (habit of view.habits!.items; track habit.id) {
                  <li class="row habit" [class.done]="habit.doneToday">
                    <p-checkbox [binary]="true" [ngModel]="habit.doneToday" [disabled]="store.busy().has(habit.id)"
                      (onChange)="store.toggleHabit(habit.id, $event.checked)"
                      [inputId]="'habit-' + habit.id" [ariaLabel]="'Cumplido hoy: ' + habit.name" />
                    <i [class]="habitIcon(habit.icon)" [style.color]="habitColor(habit.color)" aria-hidden="true"></i>
                    <label class="body title" [for]="'habit-' + habit.id">{{ habit.name }}</label>
                    @if (habit.currentStreak > 0) {
                      <span class="streak" [title]="'Racha de ' + habit.currentStreak + (habit.currentStreak === 1 ? ' día' : ' días')">
                        <i class="pi pi-bolt"></i> {{ habit.currentStreak }}
                      </span>
                    }
                  </li>
                }
              </ul>
              @if (view.habits!.total > view.habits!.items.length) {
                <p class="more">… y {{ view.habits!.total - view.habits!.items.length }} más en <a routerLink="/app/habitos">Hábitos</a></p>
              }
            </section>
          }

          @for (block of taskSections().slice(2); track block.key) {
            @if (block.section.total) {
              <ng-container [ngTemplateOutlet]="tasks" [ngTemplateOutletContext]="{ $implicit: block }" />
            }
          }

          @if (view.reminders.total) {
            <section aria-labelledby="today-reminders">
              <h3 id="today-reminders">Recordatorios ({{ view.reminders.total }})</h3>
              <ul>
                @for (reminder of view.reminders.items; track reminder.id) {
                  <li class="row">
                    <span class="time">{{ clock(reminder.dueAt) }}</span>
                    <div class="body">
                      <p class="title">{{ reminder.text }}</p>
                      @if (reminder.noteTitle) {
                        <div class="meta"><span>{{ reminder.noteTitle }}</span></div>
                      }
                    </div>
                  </li>
                }
              </ul>
              @if (view.reminders.total > view.reminders.items.length) {
                <p class="more">… y {{ view.reminders.total - view.reminders.items.length }} más en <a routerLink="/app/reminders">Recordatorios</a></p>
              }
            </section>
          }

          @if (view.resurfacedNote; as note) {
            <section aria-labelledby="today-note">
              <h3 id="today-note">Para recordar</h3>
              <div class="row">
                <i class="pi pi-history"></i>
                <div class="body">
                  <a class="title" [routerLink]="['/app/notes', note.id]">{{ note.title || 'Nota sin título' }}</a>
                  <div class="meta">
                    <span>Sin tocar hace {{ note.dormantForDays }} días</span>
                    <span>Relacionada con <a [routerLink]="['/app/notes', note.anchorId]">{{ note.anchorTitle || 'una nota reciente' }}</a></span>
                  </div>
                </div>
              </div>
            </section>
          }
        }
      }
    </div>

    <ng-template #tasks let-block>
      <section [attr.aria-labelledby]="'today-' + block.key">
        <h3 [id]="'today-' + block.key" [class.danger]="block.key === 'overdue'">{{ block.title }} ({{ block.section.total }})</h3>
        <ul>
          @for (task of block.section.items; track task.id) {
            <li class="row" [class.done]="task.status === 'done'">
              <div class="body">
                <a class="title" [routerLink]="['/app/tareas', task.id]">{{ task.title }}</a>
                <div class="meta">
                  <span><span class="dot" [style.background]="color(task)"></span>{{ task.areaName }}</span>
                  @if (!store.area() && task.rootAreaName !== task.areaName) {
                    <span>{{ task.rootAreaName }}</span>
                  }
                  <span>Prioridad {{ priority(task) }}</span>
                  @if (task.checklistTotal) {
                    <span><i class="pi pi-check-square" style="font-size: 0.7rem"></i> {{ task.checklistDone }}/{{ task.checklistTotal }}</span>
                  }
                  @if (task.recurrence) {
                    <span [attr.title]="ruleOf(task.recurrence)" [attr.aria-label]="'Se repite: ' + ruleOf(task.recurrence)"><i class="pi pi-replay" style="font-size: 0.7rem"></i></span>
                  }
                  @if (block.key === 'overdue' && task.dueDate) {
                    <span>Vencía el {{ due(task.dueDate) }}</span>
                  }
                  @if (block.key === 'inProgress' && task.dueDate) {
                    <span>Vence el {{ due(task.dueDate) }}</span>
                  }
                </div>
              </div>
              @if (task.status !== 'done') {
                <div class="actions">
                  @if (block.key !== 'inProgress' || !task.dueDate) {
                    <p-button
                      icon="pi pi-arrow-right"
                      size="small"
                      severity="secondary"
                      [text]="true"
                      [rounded]="true"
                      ariaLabel="Para mañana"
                      title="Para mañana"
                      [disabled]="store.busy().has(task.id)"
                      (onClick)="store.postpone(task.id)"
                    />
                  }
                  <p-button
                    icon="pi pi-check"
                    size="small"
                    severity="success"
                    [text]="true"
                    [rounded]="true"
                    ariaLabel="Completar"
                    title="Completar"
                    [disabled]="store.busy().has(task.id)"
                    (onClick)="store.complete(task.id)"
                  />
                </div>
              }
            </li>
          }
        </ul>
        @if (block.section.total > block.section.items.length) {
          <p class="more">… y {{ block.section.total - block.section.items.length }} más</p>
        }
      </section>
    </ng-template>
  `,
})
export class TodayPage implements OnInit {
  protected readonly store = inject(TodayStore);
  private readonly areas = inject(AreasStore);

  constructor() {
    onPullToRefresh(() => this.store.load());
  }

  /** «Todos» y cada ámbito no archivado; el valor vacío es «Todos». */
  protected readonly areaOptions = computed(() => [
    { label: 'Todos', value: '' },
    ...this.areas.roots().map((root) => ({ label: root.name, value: root.id })),
  ]);

  /** Vencidas primero; «vencen hoy» y «en curso» van tras los eventos. */
  protected readonly taskSections = computed<TaskSectionView[]>(() => {
    const view = this.store.view();
    if (!view) return [];
    return [
      { key: 'overdue', title: 'Vencidas', section: view.overdue },
      { key: 'dueToday', title: 'Vencen hoy', section: view.dueToday },
      { key: 'inProgress', title: 'En curso', section: view.inProgress },
    ];
  });

  protected readonly longDate = computed(() => {
    const day = this.store.view()?.date;
    const date = day ? new Date(`${day}T00:00:00`) : new Date();
    return date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  });

  protected readonly staleNotice = computed(() => {
    const calendar = this.store.view()?.calendar;
    if (!calendar) return '';
    const since = calendar.lastSyncedAt ? `desde el ${formatDateTime(calendar.lastSyncedAt)}` : 'todavía';
    return calendar.needsReconnect
      ? `El calendario no se sincroniza ${since}: vuelve a conectarlo en Configuración.`
      : `El calendario no se sincroniza ${since}.`;
  });

  protected habitIcon(icon: string | null): string {
    return icon ? areaIconClass(icon) : 'pi pi-check-circle';
  }

  protected habitColor(color: string | null): string | null {
    return areaHex(color);
  }

  async ngOnInit(): Promise<void> {
    // Se pide al entrar: tras cerrar sesión y entrar con otra cuenta, la vista anterior no vale.
    await Promise.all([this.store.load(), this.areas.ensureLoaded()]);
  }

  protected async setArea(value: string | null): Promise<void> {
    await this.store.setArea(value || null);
  }

  protected color(task: TodayTask): string | null {
    return areaHex(task.areaColor);
  }

  protected priority(task: TodayTask): string {
    return TASK_PRIORITY_LABELS[task.priority].toLowerCase();
  }

  protected due(day: string): string {
    return formatDueDate(day);
  }

  protected ruleOf(recurrence: string): string {
    return describeRecurrence(recurrence);
  }

  protected eventTime(event: TodayEvent): string {
    return event.allDay ? 'Todo el día' : this.clock(event.startUtc);
  }

  protected clock(utc: string): string {
    return parseApiDate(utc).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }
}
