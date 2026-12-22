import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TaskService } from '../services/api/task.service';
import { NotificationService } from '../services/notification.service';
import { AreasStore } from '../../features/areas/store/areas.store';
import { CreateTaskDialogComponent } from './create-task-dialog.component';

describe('CreateTaskDialogComponent', () => {
  const casa = { id: 'a1', name: 'Casa', pathLabel: 'Casa', color: null, icon: null, depth: 0 };

  function setup(options: unknown[], create = vi.fn((): unknown => of('t1'))) {
    const success = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: TaskService, useValue: { create } },
        { provide: NotificationService, useValue: { success } },
        {
          provide: AreasStore,
          useValue: {
            loaded: signal(true),
            error: signal(null),
            options: signal(options),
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
    dialog.created.subscribe(created);
    dialog.open();
    fixture.detectChanges();
    return { fixture, dialog, create, success, created };
  }

  it('crea la tarea en el elemento elegido y se cierra', async () => {
    const { dialog, create, success, created } = setup([casa]);
    dialog['title'].set('  Pedir cita ');
    dialog['areaId'].set('a1');
    await dialog['save']();

    expect(create).toHaveBeenCalledWith('a1', { title: 'Pedir cita' });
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

    expect(create).toHaveBeenCalledWith('a1', { title: 'Pedir cita', estimatedMinutes: 90 });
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
