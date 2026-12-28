import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TaskService } from '../services/api/task.service';
import { NotificationService } from '../services/notification.service';
import { AreasStore } from '../../features/areas/store/areas.store';
import { HabitService } from '../services/api/habit.service';
import { PlanService } from '../services/api/plan.service';
import { CalendarService } from '../../features/calendar/services/calendar.service';
import { CalendarStore } from '../../features/calendar/store/calendar.store';
import { CreateTaskDialogComponent } from './create-task-dialog.component';

describe('CreateTaskDialogComponent', () => {
  const casa = { id: 'a1', name: 'Casa', pathLabel: 'Casa', color: null, icon: null, depth: 0 };

  const reserveBlock = vi.fn();
  const firstSlot = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    reserveBlock.mockReset();
    firstSlot.mockReset().mockReturnValue(of({ slot: { startUtc: '2027-01-14T10:00:00Z', endUtc: '2027-01-14T11:30:00Z', afterDueDate: false }, calendar: null }));
  });

  function setup(options: unknown[], create = vi.fn((): unknown => of('t1'))) {
    const success = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: PlanService, useValue: { firstSlot } },
        { provide: HabitService, useValue: { occurrences: () => of([]) } },
        { provide: CalendarService, useValue: { reserveBlock, listEvents: () => of({ isSuccess: true, value: { events: [] } }) } },
        { provide: CalendarStore, useValue: { calendars: signal([{ id: 'personal', name: 'Personal', enabled: true, areaId: null }]), loadCalendars: async () => undefined } },
        { provide: TaskService, useValue: { create } },
        { provide: NotificationService, useValue: { success } },
        {
          provide: AreasStore,
          useValue: {
            loaded: signal(true),
            error: signal(null),
            options: signal(options),
            rootIdOf: () => 'a1',
            node: (id: string | null) => options.find((o) => (o as typeof casa).id === id),
            ensureLoaded: async () => undefined,
            refreshCounters: async () => undefined,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CreateTaskDialogComponent);
    const dialog = fixture.componentInstance;
    const created = vi.fn();
    dialog.changed.subscribe(created);
    dialog.open();
    fixture.detectChanges();
    return { fixture, dialog, create, success, created };
  }

  it('crea la tarea en el elemento elegido y se cierra', async () => {
    const { dialog, create, success, created } = setup([casa]);
    dialog['title'].set('  Pedir cita ');
    dialog['areaId'].set('a1');
    await dialog['save']();

    expect(create).toHaveBeenCalledWith('a1', { title: 'Pedir cita', priority: 'medium', dueDate: null });
    expect(success).toHaveBeenCalledWith('Tarea creada', 'En Casa');
    expect(created).toHaveBeenCalledOnce();
    expect(dialog['visible']()).toBe(false);
  });

  it('envía la duración estimada si se elige', async () => {
    const { dialog, create } = setup([casa]);
    dialog['title'].set('Pedir cita');
    dialog['areaId'].set('a1');
    dialog['estimatedMinutes'].set(90);
    await dialog['save']();

    expect(create).toHaveBeenCalledWith('a1', { title: 'Pedir cita', priority: 'medium', dueDate: null, estimatedMinutes: 90 });
  });

  /** planificar-al-crear-tarea 2.8. */
  describe('con fecha límite y duración', () => {
    async function fill(dialog: CreateTaskDialogComponent, fixture: ReturnType<typeof setup>['fixture']): Promise<void> {
      dialog['title'].set('Preparar la demo');
      dialog['areaId'].set('a1');
      dialog['priority'].set('high');
      dialog['dueDate'].set('2027-01-15');
      dialog['estimatedMinutes'].set(90);
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it('crea la tarea con todo, propone el hueco y avisa otra vez al reservarlo', async () => {
      const { fixture, dialog, create, created } = setup([casa]);
      expect(document.body.textContent).not.toContain('Planificar al crear');
      await fill(dialog, fixture);
      expect(document.body.textContent).toContain('Planificar al crear');
      await dialog['save']();

      expect(create).toHaveBeenCalledWith('a1', { title: 'Preparar la demo', priority: 'high', dueDate: '2027-01-15', estimatedMinutes: 90 });
      expect(firstSlot).toHaveBeenCalledWith(expect.objectContaining({ minutes: 90, dueDate: '2027-01-15' }));
      expect(reserveBlock).not.toHaveBeenCalled();
      expect(created).toHaveBeenCalledOnce();

      reserveBlock.mockReturnValue(of({ start: '2027-01-14T10:00:00Z' }));
      await dialog['blockDialog']()['save']();
      expect(reserveBlock).toHaveBeenCalledWith('t1', expect.objectContaining({ startUtc: '2027-01-14T10:00:00.000Z', endUtc: '2027-01-14T11:30:00.000Z' }));
      expect(created).toHaveBeenCalledTimes(2);
    });

    it('si la creación falla no se abre el diálogo de reservar', async () => {
      const { fixture, dialog } = setup([casa], vi.fn(() => throwError(() => new Error('x'))));
      await fill(dialog, fixture);
      await dialog['save']();
      expect(firstSlot).not.toHaveBeenCalled();
    });

    it('desmarcada no propone nada', async () => {
      localStorage.setItem('plan_on_create', 'false');
      const { fixture, dialog, create } = setup([casa]);
      await fill(dialog, fixture);
      await dialog['save']();
      expect(create).toHaveBeenCalledOnce();
      expect(firstSlot).not.toHaveBeenCalled();
    });
  });

  it('si falla, lo dice y conserva lo escrito', async () => {
    const { dialog, created } = setup([casa], vi.fn(() => throwError(() => new Error('x'))));
    dialog['title'].set('Pedir cita');
    dialog['areaId'].set('a1');
    await dialog['save']();

    expect(dialog['error']()).toBeTruthy();
    expect(dialog['visible']()).toBe(true);
    expect(dialog['title']()).toBe('Pedir cita');
    expect(dialog['saving']()).toBe(false);
    expect(created).not.toHaveBeenCalled();
  });

  it('sin ámbitos explica por qué y lleva a crearlos', () => {
    setup([]);
    expect(document.body.textContent).toContain('todavía no tienes ninguno');
    expect(document.body.textContent).toContain('Ir a crear un ámbito');
  });
});
