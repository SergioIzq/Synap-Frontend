import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { of } from 'rxjs';
import { TaskSummary } from '../../../core/models';
import { NotificationService } from '../../../core/services/notification.service';
import { AreaService } from '../../../core/services/api/area.service';
import { TaskService } from '../../../core/services/api/task.service';
import { TaskTemplateService } from '../../../core/services/api/task-template.service';
import { TimeBlockActions } from '../../calendar/services/time-block-actions.service';
import { AreaTasksStore } from '../store/area-tasks.store';
import { AreasStore } from '../store/areas.store';
import { AreaTasksComponent } from './area-tasks.component';

const task = (id: string, estimatedMinutes?: number): TaskSummary => ({
  id, title: `Tarea ${id}`, status: 'todo', priority: 'medium', dueDate: null, areaId: 'web', areaName: 'Web', areaColor: null,
  checklistDone: 0, checklistTotal: 0, createdAt: '2026-12-01T10:00:00', estimatedMinutes,
});

/** planificar-mi-dia 2.2 (specs/tareas «Elegir y ver la duración estimada»). */
describe('AreaTasksComponent', () => {
  it.each(['list', 'board'] as const)('muestra la duración estimada solo en las tareas que la tienen (%s)', async (view) => {
    TestBed.configureTestingModule({
      imports: [AreaTasksComponent],
      providers: [
        provideRouter([]),
        AreaTasksStore,
        { provide: AreaService, useValue: { tasks: () => of([task('a', 90), task('b')]) } },
        { provide: TaskService, useValue: {} },
        { provide: TaskTemplateService, useValue: { list: () => of([]) } },
        { provide: AreasStore, useValue: { roots: signal([]), options: signal([]) } },
        { provide: NotificationService, useValue: {} },
        { provide: ConfirmationService, useValue: {} },
        { provide: TimeBlockActions, useValue: {} },
      ],
    });
    const store = TestBed.inject(AreaTasksStore);
    await store.load('web');
    store.setView(view);
    const fixture = TestBed.createComponent(AreaTasksComponent);
    fixture.componentRef.setInput('areaId', 'web');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Tarea b');
    const chips = Array.from(el.querySelectorAll('[title="Duración estimada"]'));
    expect(chips.map((chip) => chip.textContent!.trim())).toEqual(['1 h 30 min']);
  });
});
