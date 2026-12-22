import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { TaskTemplate } from '../../../core/models';
import { TaskTemplateService } from '../../../core/services/api/task-template.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TaskTemplatesPage } from './task-templates.page';

const TRIP: TaskTemplate = {
  id: 'viaje',
  name: 'Viaje',
  tasks: [
    { title: 'Reservar hotel', description: 'Céntrico', priority: 'high', checklist: ['buscar', 'pagar'], offsetDays: -30 },
    { title: 'Comprar guía', description: null, priority: 'medium', checklist: [], offsetDays: null },
  ],
};

/** plantillas-de-tareas 2.2 a 2.4 (specs/plantillas-tareas «Página Plantillas»). */
describe('TaskTemplatesPage', () => {
  let fixture: ComponentFixture<TaskTemplatesPage>;
  let service: Record<'list' | 'create' | 'update' | 'delete', ReturnType<typeof vi.fn>>;
  let confirm: ReturnType<typeof vi.fn>;

  // El diálogo se pinta en body: se busca en todo el documento.
  const button = (label: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label,
    )!;
  const titles = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[id^="template-title"]'));
  const editing = () => !!document.querySelector('#template-name');

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
  }

  async function click(label: string): Promise<void> {
    button(label).click();
    await settle();
  }

  async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  async function create(templates: TaskTemplate[]): Promise<void> {
    service.list.mockReturnValue(of(templates));
    fixture = TestBed.createComponent(TaskTemplatesPage);
    document.body.appendChild(fixture.nativeElement);
    await settle();
  }

  beforeEach(() => {
    service = { list: vi.fn(), create: vi.fn(() => of(undefined)), update: vi.fn(() => of(undefined)), delete: vi.fn(() => of(undefined)) };
    confirm = vi.fn();
    TestBed.configureTestingModule({
      imports: [TaskTemplatesPage],
      providers: [
        provideRouter([]),
        { provide: TaskTemplateService, useValue: service },
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
  });

  afterEach(() => fixture.destroy());

  it('sin plantillas explica para qué sirven y crea la primera', async () => {
    await create([]);
    await click('Crear la primera');
    expect(button('Guardar').disabled).toBe(true);

    await type(document.querySelector<HTMLInputElement>('#template-name')!, ' Asignatura nueva ');
    await type(titles()[0], 'Leer la guía docente');
    await click('Mostrar los detalles de la tarea 1');
    await type(document.querySelector<HTMLTextAreaElement>('textarea[id^="template-steps"]')!, 'horario\n\n  evaluación ');
    await click('Añadir tarea');
    expect(document.activeElement).toBe(titles()[1]);
    await type(titles()[1], 'Comprar el libro');
    await click('Guardar');

    expect(service.create).toHaveBeenCalledWith({
      name: 'Asignatura nueva',
      tasks: [
        { title: 'Leer la guía docente', description: null, priority: 'medium', checklist: ['horario', 'evaluación'], offsetDays: null },
        { title: 'Comprar el libro', description: null, priority: 'medium', checklist: [], offsetDays: null },
      ],
    });
    expect(service.list).toHaveBeenCalledTimes(2);
  }, 15_000);

  it('editar sin tocar nada conserva todo, y reordena con los botones', async () => {
    await create([TRIP]);
    expect(fixture.nativeElement.textContent).toContain('2 tareas');

    await click('Editar Viaje');
    await click('Subir la tarea 2');
    expect(titles().map((i) => i.value)).toEqual(['Comprar guía', 'Reservar hotel']);
    // Ya es la primera: el foco pasa al botón de bajar de la misma tarea.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Bajar la tarea 1');
    await click('Bajar la tarea 1');
    await click('Guardar');

    expect(service.update).toHaveBeenCalledWith('viaje', { name: 'Viaje', tasks: TRIP.tasks });
  });

  it('los días del plazo tienen que estar entre 1 y 365', async () => {
    await create([TRIP]);
    await click('Editar Viaje');
    await type(document.querySelector<HTMLInputElement>('input.days')!, '366');
    await click('Guardar');

    expect(document.querySelector('[role="alert"]')!.textContent).toContain('Tarea 1: indica los días');
    expect(service.update).not.toHaveBeenCalled();
  });

  it('duplicar abre una copia sin guardar', async () => {
    await create([TRIP]);
    await click('Duplicar Viaje');

    expect(document.querySelector<HTMLInputElement>('#template-name')!.value).toBe('Viaje (copia)');
    expect(service.create).not.toHaveBeenCalled();
    await click('Guardar');
    expect(service.create).toHaveBeenCalledWith({ name: 'Viaje (copia)', tasks: TRIP.tasks });
  });

  it('si falla al guardar muestra el error y conserva lo escrito', async () => {
    service.update.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { error: { message: 'Tarea 1: error de la API.' } } })),
    );
    await create([TRIP]);
    await click('Editar Viaje');
    await type(titles()[0], 'Reservar apartamento');
    await click('Guardar');

    expect(document.querySelector('[role="alert"]')!.textContent).toContain('Tarea 1: error de la API.');
    expect(titles()[0].value).toBe('Reservar apartamento');
  });

  it('cerrar con cambios pregunta; sin cambios, no', async () => {
    await create([TRIP]);
    await click('Editar Viaje');
    await type(titles()[0], 'Otra cosa');

    confirm.mockImplementation((c: Confirmation) => c.reject!());
    await click('Cancelar');
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(editing()).toBe(true);
    expect(titles()[0].value).toBe('Otra cosa');

    confirm.mockClear();
    await type(titles()[0], 'Reservar hotel');
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('borra tras confirmar', async () => {
    await create([TRIP]);
    confirm.mockImplementation((c: Confirmation) => c.accept!());
    await click('Borrar Viaje');

    expect(service.delete).toHaveBeenCalledWith('viaje');
    expect(fixture.nativeElement.textContent).toContain('Crear la primera');
  });
});
