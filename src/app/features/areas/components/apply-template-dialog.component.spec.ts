import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Select } from 'primeng/select';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { TaskTemplate, todayIso } from '../../../core/models';
import { TaskTemplateService } from '../../../core/services/api/task-template.service';
import { AreaTasksStore } from '../store/area-tasks.store';
import { ApplyTemplateDialogComponent } from './apply-template-dialog.component';

const task = (title: string, offsetDays: number | null) => ({ title, offsetDays, description: null, priority: 'medium' as const, checklist: [] });
const TRIP: TaskTemplate = { id: 'viaje', name: 'Viaje', tasks: [task('Hacer la maleta', -1), task('Volar', 0), task('Comprar guía', null)] };

/** plantillas-de-tareas 2.5 (specs/plantillas-tareas «Usar una plantilla desde un elemento»). */
describe('ApplyTemplateDialogComponent', () => {
  let fixture: ComponentFixture<ApplyTemplateDialogComponent>;
  let applyTemplate: ReturnType<typeof vi.fn>;
  let list: ReturnType<typeof vi.fn>;

  const rows = () => Array.from(document.querySelectorAll('ul[aria-label="Tareas que se van a crear"] li')).map((li) => li.textContent!.trim());
  const date = () => document.querySelector<HTMLInputElement>('#apply-date')!;
  const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
  }

  async function open(templates: TaskTemplate[]): Promise<void> {
    list.mockReturnValue(of(templates));
    fixture.componentInstance.open();
    await settle();
  }

  /** El campo muestra «dd/mm/aaaa». */
  const shown = (day: string) => day.split('-').reverse().join('/');

  async function choose(day: string): Promise<void> {
    fixture.debugElement.query(By.directive(Select)).triggerEventHandler('ngModelChange', 'viaje');
    date().dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));
    date().value = shown(day);
    date().dispatchEvent(new Event('input'));
    await settle();
  }

  beforeEach(() => {
    applyTemplate = vi.fn().mockResolvedValue(undefined);
    list = vi.fn();
    TestBed.configureTestingModule({
      imports: [ApplyTemplateDialogComponent],
      providers: [
        provideRouter([]),
        { provide: TaskTemplateService, useValue: { list } },
        { provide: AreaTasksStore, useValue: { applyTemplate } },
      ],
    });
    fixture = TestBed.createComponent(ApplyTemplateDialogComponent);
  });

  afterEach(() => fixture.destroy());

  it('propone hoy y muestra cada tarea con su fecha, que cambia con la elegida', async () => {
    await open([TRIP]);
    expect(date().value).toBe(shown(todayIso()));
    expect(submit().disabled).toBe(true);

    await choose('2090-03-10');
    expect(rows()).toEqual([expect.stringMatching(/Hacer la maleta.*9 mar/), expect.stringMatching(/Volar.*10 mar/), expect.stringMatching(/Comprar guía.*Sin fecha/)]);

    await choose('2090-03-12');
    expect(rows()[0]).toMatch(/11 mar/);
    expect(rows().join()).not.toContain('ya pasada');
    expect(submit().textContent).toContain('Crear 3 tareas');
  });

  it('distingue las fechas ya pasadas', async () => {
    await open([TRIP]);
    await choose(todayIso());

    expect(rows()[0]).toContain('ya pasada');
    expect(rows()[1]).not.toContain('ya pasada');
  });

  it('crea las tareas y se cierra; si falla sigue abierto con el error y lo elegido', async () => {
    await open([TRIP]);
    await choose('2090-03-10');
    applyTemplate.mockRejectedValueOnce(new Error('Elemento archivado.'));
    submit().click();
    await settle();
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('Elemento archivado.');
    expect(date().value).toBe('10/03/2090');
    expect(rows()).toHaveLength(3);

    submit().click();
    await settle();
    expect(applyTemplate).toHaveBeenLastCalledWith('viaje', '2090-03-10');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('sin plantillas lo explica y enlaza con la página', async () => {
    await open([]);

    expect(document.body.textContent).toContain('Aún no tienes plantillas');
    expect(document.querySelector('a[href="/app/plantillas"]')).not.toBeNull();
    expect(document.querySelector('button[type="submit"]')).toBeNull();
  });
});
