import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Observable, firstValueFrom } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';
import {
  ChecklistItem,
  ChecklistView,
  MAX_CHECKLIST_ITEMS,
  MAX_CHECKLIST_TEXT,
  MAX_TASK_DESCRIPTION,
  MAX_TASK_TITLE,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TaskDetail,
  TaskPriority,
  TaskStatus,
  describeRecurrence,
  isOverdue,
} from '../../../core/models';
import { TaskService } from '../../../core/services/api/task.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CompletionSoundService } from '../../../core/services/completion-sound.service';
import { apiErrorMessage, isHandledGlobally } from '../../../core/utils/http-errors';
import { wideHost } from '../../../core/utils/wide-host';
import { DatePickerComponent } from '../../../shared/components/date-picker.component';
import { DurationPickerComponent } from '../../../shared/components/duration-picker.component';
import { RecurrencePickerComponent } from '../../../shared/components/recurrence-picker.component';
import { NoteRemindersComponent } from '../../reminders/components/note-reminders.component';
import { AreaPickerComponent } from '../components/area-picker.component';
import { TaskBlocksComponent } from '../../calendar/components/task-blocks.component';
import { TimeBlockActions } from '../../calendar/services/time-block-actions.service';
import { onFocusChange } from '../../../core/stores/focus.store';
import { FocusTimeComponent } from '../../focus/components/focus-time.component';
import { announceStatusChange } from '../store/area-tasks.store';
import { AreasStore } from '../store/areas.store';

/**
 * Detalle de una tarea en «/app/tareas/:id» (specs/tareas «Detalle de una tarea»): todos sus campos,
 * la checklist con su progreso y reordenación por arrastre, sus recordatorios pendientes, y mover o
 * borrar. Es también el destino del enlace de los recordatorios de Telegram.
 */
@Component({
  selector: 'app-task-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DurationPickerComponent,
    RecurrencePickerComponent,
    AreaPickerComponent,
    ButtonModule,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    CheckboxModule,
    DialogModule,
    FormsModule,
    DatePickerComponent,
    FocusTimeComponent,
    InputTextModule,
    NgTemplateOutlet,
    NoteRemindersComponent,
    ProgressBarModule,
    RouterLink,
    SelectButtonModule,
    SelectModule,
    SkeletonModule,
    TaskBlocksComponent,
    TextareaModule,
  ],
  styles: [`
    :host { display: block; }

    /*
     * specs/web-experience «Las páginas de escritorio aprovechan el ancho y la altura»
     * (aprovechar-ancho-escritorio D5): con sitio, título, descripción y checklist a la izquierda y
     * las propiedades, los recordatorios y las acciones en una columna lateral.
     */
    .layout.wide { display: grid; grid-template-columns: minmax(0, 1fr) 20rem; gap: 1.5rem; align-items: start; }
    .side { min-width: 0; }
    .side .fields { grid-template-columns: 1fr; margin-top: 0; }
    .side .danger-zone { margin-top: 1.25rem; }
    .side app-note-reminders, .side app-task-blocks, .side app-focus-time { display: block; }
    textarea.tall { min-height: 12rem; }

    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

    nav.crumbs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem;
      margin-bottom: 0.6rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);
      a { color: inherit; text-decoration: none; }
      a:hover { color: var(--p-text-color); text-decoration: underline; }
      i { font-size: var(--synap-text-xs); }
    }

    .card {
      padding: 1.1rem 1.15rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
    }

    .title-row { display: flex; align-items: flex-start; gap: 0.5rem; }
    .title-input { flex: 1; min-width: 0; font-size: var(--synap-text-xl); font-weight: 700; letter-spacing: -0.02em; }

    .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 0.75rem; margin-top: 0.9rem; }
    label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    .full { width: 100%; }
    :host ::ng-deep .full .p-select, :host ::ng-deep p-selectbutton { width: 100%; }
    .overdue { color: var(--synap-overdue); font-weight: 600; }
    textarea { width: 100%; min-height: 6rem; margin-top: 0.75rem; resize: vertical; }
    .save { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.6rem; }

    section { margin-top: 1.25rem; }
    h2 { margin: 0 0 0.6rem; font-size: var(--synap-text-md); display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    h2 small { font-weight: 500; color: var(--p-text-muted-color); }
    :host ::ng-deep .p-progressbar { height: 0.4rem; margin-bottom: 0.75rem; }

    .items { list-style: none; margin: 0 0 0.6rem; padding: 0; display: flex; flex-direction: column; gap: 0.2rem; }

    .item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.3rem 0.25rem;
      border-radius: var(--synap-radius-control);
      background: var(--p-content-background);

      .handle { cursor: grab; color: var(--p-text-muted-color); padding: 0.2rem; touch-action: none; }
      .text { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: var(--synap-text-sm); cursor: text; background: none; border: 0; padding: 0.2rem 0; text-align: left; color: inherit; font: inherit; }
      &.done .text { text-decoration: line-through; color: var(--p-text-muted-color); }
      input { flex: 1; min-width: 0; }
    }

    .cdk-drag-preview { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2); }
    .cdk-drag-placeholder { opacity: 0.35; }

    .add { display: flex; gap: 0.5rem; input { flex: 1; min-width: 0; } }

    .danger-zone { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1.5rem; }
    .muted { margin: 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .missing { text-align: center; padding: 3rem 1rem; i { font-size: var(--synap-text-xl); color: var(--p-text-muted-color); } h1 { font-size: var(--synap-text-xl); } }
    .move-form { display: flex; flex-direction: column; gap: 0.75rem; }
    .rule { display: flex; align-items: center; gap: 0.3rem; margin-top: 0.3rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    @if (state() === 'missing') {
      <div class="missing">
        <i class="pi pi-check-square"></i>
        <h1>No se encontró esta tarea</h1>
        <p class="muted">Puede que se haya borrado o que el enlace no sea tuyo.</p>
        <p-button label="Ir a Ámbitos" icon="pi pi-arrow-left" routerLink="/app/ambitos" />
      </div>
    } @else if (task(); as t) {
      <!-- El título visible es el campo de texto. -->
      <h1 class="sr-only">{{ t.title }}</h1>
      <nav class="crumbs" aria-label="Ruta">
        <a routerLink="/app/ambitos">Ámbitos</a>
        @for (crumb of t.areaPath; track crumb.id) {
          <i class="pi pi-chevron-right"></i>
          <a [routerLink]="['/app/ambitos', crumb.id]">{{ crumb.name }}</a>
        }
      </nav>

      <ng-template #props>
          <div class="fields">
            <div>
              <label>Estado</label>
              <p-selectbutton
                [options]="statusOptions"
                optionLabel="label"
                optionValue="value"
                [allowEmpty]="false"
                size="small"
                [ngModel]="t.status"
                (ngModelChange)="setStatus($event)"
                [ngModelOptions]="{ standalone: true }"
                aria-label="Estado"
              />
            </div>
            <div>
              <label for="task-priority">Prioridad</label>
              <p-select
                class="full"
                inputId="task-priority"
                [options]="priorityOptions"
                optionLabel="label"
                optionValue="value"
                size="small"
                [ngModel]="priority()"
                (ngModelChange)="priority.set($event)"
                [ngModelOptions]="{ standalone: true }"
              />
            </div>
            <div>
              <label for="task-due">Fecha límite @if (overdue()) { <span class="overdue">(vencida)</span> }</label>
              <app-date-picker inputId="task-due" size="small" [class.overdue]="overdue()" [(value)]="dueDate" />
            </div>
            <div>
              <label for="task-estimate">Duración estimada</label>
              <app-duration-picker class="full" inputId="task-estimate" [(value)]="estimatedMinutes" />
            </div>
            <div>
              <label>Repetición</label>
              <app-recurrence-picker [dueDate]="dueDate() || null" [(value)]="recurrence" />
              @if (t.recurrence) {
                <small class="rule"><i class="pi pi-replay" aria-hidden="true"></i> {{ ruleOf(t.recurrence) }}</small>
              }
            </div>
          </div>
      </ng-template>

      <ng-template #sideBlocks>
        <app-focus-time class="boxed" [areaId]="t.areaId" [taskId]="t.id" [taskTitle]="t.title" [estimatedMinutes]="t.estimatedMinutes ?? null" [canStart]="t.status !== 'done'" />
        <app-task-blocks [taskId]="t.id" [taskTitle]="t.title" [areaId]="t.areaId" [estimatedMinutes]="t.estimatedMinutes ?? null" [dueDate]="t.dueDate" [done]="t.status === 'done'" />
        <app-note-reminders [taskId]="t.id" [suggestedText]="t.title" />

        <div class="danger-zone">
          <p-button label="Mover" icon="pi pi-arrows-alt" size="small" severity="secondary" [outlined]="true" (onClick)="openMove()" />
          <p-button label="Eliminar" icon="pi pi-trash" size="small" severity="danger" [outlined]="true" (onClick)="confirmDelete()" />
        </div>
      </ng-template>

      <div class="layout" [class.wide]="wide()">
      <div class="main">
      <div class="card">
        <form (submit)="$event.preventDefault(); save()">
          <div class="title-row">
            <input pInputText class="title-input" [value]="title()" (input)="title.set($any($event.target).value)" [attr.maxlength]="maxTitle" aria-label="Título" />
          </div>

          @if (!wide()) {
            <ng-container *ngTemplateOutlet="props" />
          }

          <textarea pTextarea [class.tall]="wide()" [value]="description()" (input)="description.set($any($event.target).value)" [attr.maxlength]="maxDescription" placeholder="Descripción (opcional)" aria-label="Descripción"></textarea>

          @if (dirty()) {
            <div class="save">
              <p-button label="Descartar" severity="secondary" [text]="true" size="small" (onClick)="fill(t)" />
              <p-button type="submit" label="Guardar" icon="pi pi-check" size="small" [loading]="saving()" [disabled]="!title().trim()" />
            </div>
          }
        </form>

        <section>
          <h2>Checklist <small>{{ checklistDone() }} de {{ t.checklist.length }}</small></h2>
          @if (t.checklist.length > 0) {
            <p-progressbar [value]="checklistPercent()" [showValue]="false" />
          }
          <ul class="items" cdkDropList (cdkDropListDropped)="reorder($event)" aria-label="Checklist">
            @for (item of t.checklist; track item.id) {
              <li class="item" cdkDrag [cdkDragData]="item" [class.done]="item.done">
                <i class="pi pi-bars handle" cdkDragHandle aria-hidden="true"></i>
                <p-checkbox [binary]="true" [ngModel]="item.done" (ngModelChange)="toggle(item, $event)" [ariaLabel]="item.text" />
                @if (editingItem() === item.id) {
                  <input pInputText size="small" [value]="item.text" [attr.maxlength]="maxItemText"
                    (keydown.enter)="rename(item, $any($event.target).value)"
                    (keydown.escape)="editingItem.set(null)"
                    (blur)="rename(item, $any($event.target).value)"
                    aria-label="Texto del ítem" />
                } @else {
                  <button type="button" class="text" (click)="editingItem.set(item.id)">{{ item.text }}</button>
                }
                <p-button icon="pi pi-trash" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Borrar ítem" (onClick)="confirmRemove(item)" />
              </li>
            }
          </ul>
          @if (t.checklist.length < maxItems) {
            <form class="add" (submit)="$event.preventDefault(); addItem()">
              <input pInputText size="small" [value]="newItem()" (input)="newItem.set($any($event.target).value)" [attr.maxlength]="maxItemText" placeholder="Añadir un paso…" aria-label="Nuevo ítem" />
              <p-button type="submit" icon="pi pi-plus" size="small" severity="secondary" [outlined]="true" ariaLabel="Añadir ítem" [disabled]="!newItem().trim()" />
            </form>
          }
        </section>
      </div>

      @if (!wide()) {
        <ng-container *ngTemplateOutlet="sideBlocks" />
      }
      </div>

      @if (wide()) {
        <aside class="side" aria-label="Propiedades de la tarea">
          <div class="card">
            <ng-container *ngTemplateOutlet="props" />
          </div>
          <ng-container *ngTemplateOutlet="sideBlocks" />
        </aside>
      }
      </div>

      <p-dialog header="Mover tarea" [visible]="moving()" (visibleChange)="moving.set($event)" [modal]="true" [dismissableMask]="true" [draggable]="false" [style]="{ width: 'min(440px, calc(100vw - 2rem))' }">
        <div class="move-form">
          <app-area-picker [options]="areas.options()" [(value)]="moveTarget" [clearable]="false" placeholder="Elige un elemento" ariaLabel="Destino" />
          <div class="buttons">
            <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="moving.set(false)" />
            <p-button label="Mover" icon="pi pi-check" [disabled]="!moveTarget() || moveTarget() === t.areaId" (onClick)="move()" />
          </div>
        </div>
      </p-dialog>
    } @else {
      <p-skeleton height="1.2rem" width="40%" />
      <p-skeleton height="14rem" styleClass="mt-3" />
    }
  `,
})
export class TaskDetailPage {
  protected readonly areas = inject(AreasStore);
  private readonly service = inject(TaskService);
  private readonly notifications = inject(NotificationService);
  private readonly sound = inject(CompletionSoundService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly timeBlocks = inject(TimeBlockActions);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reminders = viewChild(NoteRemindersComponent);

  protected readonly maxTitle = MAX_TASK_TITLE;
  protected readonly maxDescription = MAX_TASK_DESCRIPTION;
  protected readonly maxItems = MAX_CHECKLIST_ITEMS;
  protected readonly maxItemText = MAX_CHECKLIST_TEXT;
  protected readonly statusOptions = TASK_STATUSES.map((value) => ({ value, label: TASK_STATUS_LABELS[value] }));
  protected readonly priorityOptions = TASK_PRIORITIES.map((value) => ({ value, label: TASK_PRIORITY_LABELS[value] }));

  /** Con sitio para dos columnas (aprovechar-ancho-escritorio D5). */
  protected readonly wide = wideHost(900);

  protected readonly task = signal<TaskDetail | null>(null);
  protected readonly state = signal<'loading' | 'found' | 'missing'>('loading');
  protected readonly saving = signal(false);

  // Campos en edición; se guardan juntos con «Guardar». El estado se guarda al momento.
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly priority = signal<TaskPriority>('medium');
  protected readonly dueDate = signal('');
  protected readonly recurrence = signal<string | null>(null);
  protected readonly estimatedMinutes = signal<number | null>(null);

  protected readonly newItem = signal('');
  protected readonly editingItem = signal<string | null>(null);
  protected readonly moving = signal(false);
  protected readonly moveTarget = signal<string | null>(null);

  protected readonly dirty = computed(() => {
    const t = this.task();
    if (!t) return false;
    return (
      this.title() !== t.title ||
      this.description() !== (t.description ?? '') ||
      this.priority() !== t.priority ||
      this.dueDate() !== (t.dueDate ?? '') ||
      this.recurrence() !== (t.recurrence ?? null) ||
      this.estimatedMinutes() !== (t.estimatedMinutes ?? null)
    );
  });

  protected readonly overdue = computed(() => {
    const t = this.task();
    return !!t && isOverdue({ status: t.status, dueDate: this.dueDate() || null });
  });

  protected readonly checklistDone = computed(() => this.task()?.checklist.filter((item) => item.done).length ?? 0);

  protected readonly checklistPercent = computed(() => {
    const total = this.task()?.checklist.length ?? 0;
    return total === 0 ? 0 : Math.round((this.checklistDone() / total) * 100);
  });

  constructor() {
    void this.areas.ensureLoaded();
    // Marcarla como hecha desde el aviso del pomodoro; con cambios sin guardar no se pisan.
    onFocusChange(() => {
      const id = this.task()?.id;
      if (id && !this.dirty()) void this.load(id);
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id) void this.load(id);
    });
  }

  private async load(id: string): Promise<void> {
    try {
      const task = await firstValueFrom(this.service.get(id));
      this.task.set(task);
      this.fill(task);
      this.state.set('found');
    } catch (err) {
      if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 400)) {
        this.state.set('missing');
      }
    }
  }

  protected fill(task: TaskDetail): void {
    this.title.set(task.title);
    this.description.set(task.description ?? '');
    this.priority.set(task.priority);
    this.dueDate.set(task.dueDate ?? '');
    this.recurrence.set(task.recurrence ?? null);
    this.estimatedMinutes.set(task.estimatedMinutes ?? null);
  }

  /** La regla en palabras, con el mismo texto que los recordatorios («Todos los lunes»). */
  protected ruleOf(recurrence: string): string {
    return describeRecurrence(recurrence);
  }

  protected async save(): Promise<void> {
    const t = this.task();
    if (!t || !this.title().trim()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(this.service.update(t.id, {
        title: this.title().trim(),
        description: this.description().trim() || null,
        status: t.status,
        priority: this.priority(),
        dueDate: this.dueDate() || null,
        recurrence: this.dueDate() ? this.recurrence() : null,
        estimatedMinutes: this.estimatedMinutes(),
      }));
      this.notifications.success('Tarea guardada');
      await this.load(t.id);
    } catch (err) {
      this.report(err, 'No se pudo guardar la tarea.');
    } finally {
      this.saving.set(false);
    }
  }

  protected async setStatus(status: TaskStatus): Promise<void> {
    const t = this.task();
    if (!t || t.status === status) return;
    this.task.set({ ...t, status });
    try {
      const change = await firstValueFrom(this.service.setStatus(t.id, status));
      announceStatusChange(this.notifications, change);
      if (change.nextOccurrence) {
        // La completada queda como historial, sin repetición; la siguiente ya existe.
        this.task.update((current) => (current ? { ...current, recurrence: null } : current));
        if (this.recurrence() === t.recurrence) this.recurrence.set(null);
      }
      if (change.cancelledReminders > 0) this.reminders()?.reload();
      void this.areas.refreshCounters();
    } catch (err) {
      this.task.set(t);
      this.report(err, 'No se pudo cambiar el estado.');
    }
  }

  // ---- Checklist: cada operación devuelve la lista entera y se pinta tal cual ----

  protected async addItem(): Promise<void> {
    const text = this.newItem().trim();
    const t = this.task();
    if (!t || !text) return;
    if (await this.applyChecklist(this.service.addItem(t.id, text), 'No se pudo añadir el ítem.')) {
      this.newItem.set('');
    }
  }

  protected async toggle(item: ChecklistItem, done: boolean): Promise<void> {
    const t = this.task();
    if (!t) return;
    // Al momento: el progreso se actualiza sin esperar al servidor.
    const checklist = t.checklist.map((i) => (i.id === item.id ? { ...i, done } : i));
    this.task.set({ ...t, checklist });
    if (done) this.sound.play(checklist.every((i) => i.done));
    if (!(await this.applyChecklist(this.service.updateItem(t.id, item.id, { done }), 'No se pudo marcar el ítem.'))) {
      this.task.set(t);
    }
  }

  protected async rename(item: ChecklistItem, value: string): Promise<void> {
    if (this.editingItem() !== item.id) return;
    this.editingItem.set(null);
    const text = value.trim();
    const t = this.task();
    if (!t || !text || text === item.text) return;
    await this.applyChecklist(this.service.updateItem(t.id, item.id, { text }), 'No se pudo cambiar el ítem.');
  }

  /** specs/web-experience: borrar un ítem con texto pide confirmación. */
  protected confirmRemove(item: ChecklistItem): void {
    this.confirmation.confirm({
      header: 'Borrar ítem',
      message: `¿Borrar «${item.text}» de la checklist?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Borrar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => {
        const t = this.task();
        if (t) void this.applyChecklist(this.service.deleteItem(t.id, item.id), 'No se pudo borrar el ítem.');
      },
    });
  }

  protected async reorder(event: CdkDragDrop<unknown>): Promise<void> {
    const t = this.task();
    if (!t || event.previousIndex === event.currentIndex) return;
    const items = [...t.checklist];
    moveItemInArray(items, event.previousIndex, event.currentIndex);
    this.task.set({ ...t, checklist: items });
    if (!(await this.applyChecklist(this.service.reorder(t.id, items.map((i) => i.id)), 'No se pudo reordenar.'))) {
      this.task.set(t);
    }
  }

  private async applyChecklist(request: Observable<ChecklistView>, fallback: string): Promise<boolean> {
    try {
      const view = await firstValueFrom(request);
      const t = this.task();
      if (t) this.task.set({ ...t, checklist: view.items });
      return true;
    } catch (err) {
      this.report(err, fallback);
      return false;
    }
  }

  // ---- Mover y borrar ----

  protected openMove(): void {
    this.moveTarget.set(this.task()?.areaId ?? null);
    this.moving.set(true);
  }

  protected async move(): Promise<void> {
    const t = this.task();
    const target = this.moveTarget();
    if (!t || !target) return;
    try {
      await firstValueFrom(this.service.move(t.id, target));
      this.notifications.success('Tarea movida');
      this.moving.set(false);
      await this.load(t.id);
      void this.areas.refreshCounters();
    } catch (err) {
      this.report(err, 'No se pudo mover la tarea.');
    }
  }

  /** specs/web-experience «Borrado de tarea cancelado». */
  protected async confirmDelete(): Promise<void> {
    const t = this.task();
    if (!t) return;
    const blocks = await this.timeBlocks.deleteTaskWarning(t.id);
    this.confirmation.confirm({
      header: 'Eliminar tarea',
      message: `«${t.title}» y su checklist se eliminarán definitivamente. Sus recordatorios se conservan sin enlace.${blocks} ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.delete(t),
    });
  }

  private async delete(task: TaskDetail): Promise<void> {
    try {
      await firstValueFrom(this.service.delete(task.id));
      this.notifications.success('Tarea eliminada');
      void this.areas.refreshCounters();
      await this.router.navigate(['/app/ambitos', task.areaId]);
    } catch (err) {
      this.report(err, 'No se pudo eliminar la tarea.');
    }
  }

  private report(err: unknown, fallback: string): void {
    if (!isHandledGlobally(err)) {
      this.notifications.error(apiErrorMessage(err, fallback));
    }
  }
}
