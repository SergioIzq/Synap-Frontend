import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AreaTasksStore } from '../store/area-tasks.store';
import { TaskQuickCreateComponent } from './task-quick-create.component';

/** crear-tarea-con-checklist tareas 2.2 y 2.3: el formulario ampliado y las teclas de los pasos. */
describe('TaskQuickCreateComponent', () => {
  let fixture: ComponentFixture<TaskQuickCreateComponent>;
  let store: { create: ReturnType<typeof vi.fn>; saving: ReturnType<typeof signal<boolean>> };
  let el: HTMLElement;

  const titleInput = () => el.querySelector<HTMLInputElement>('input[aria-label="Nueva tarea"]')!;
  const stepInputs = () => Array.from(el.querySelectorAll<HTMLInputElement>('.steps input'));
  const stepValues = () => stepInputs().map((i) => i.value);

  async function type(input: HTMLInputElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function key(input: HTMLInputElement, name: string): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key: name, cancelable: true, bubbles: true });
    input.dispatchEvent(event);
    fixture.detectChanges();
    await fixture.whenStable();
    return event;
  }

  async function paste(input: HTMLInputElement, text: string): Promise<void> {
    const event = Object.assign(new Event('paste', { cancelable: true, bubbles: true }), {
      clipboardData: { getData: () => text },
    });
    input.dispatchEvent(event);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function submit(): Promise<void> {
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    store = { create: vi.fn().mockResolvedValue(undefined), saving: signal(false) };
    TestBed.configureTestingModule({
      imports: [TaskQuickCreateComponent],
      providers: [{ provide: AreaTasksStore, useValue: store }],
    });
    fixture = TestBed.createComponent(TaskQuickCreateComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('envía la duración estimada y vuelve a «Sin estimar» al crear', async () => {
    await type(titleInput(), 'Preparar la demo');
    fixture.componentInstance['estimatedMinutes'].set(90);
    await submit();

    expect(store.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Preparar la demo', estimatedMinutes: 90 }));
    expect(fixture.componentInstance['estimatedMinutes']()).toBeNull();
  });

  it('stays folded until a title is typed', async () => {
    expect(el.querySelector('.more')).toBeNull();

    await type(titleInput(), 'Preparar viaje');

    expect(el.querySelector('.more')).not.toBeNull();
    expect(stepValues()).toEqual(['']);
  });

  it('creates with only the title as a medium, undated task without checklist', async () => {
    await type(titleInput(), '  Llamar al banco ');
    await submit();

    expect(store.create).toHaveBeenCalledWith({ title: 'Llamar al banco', priority: 'medium', dueDate: null });
  });

  it('Enter in a step adds an empty step below without creating the task', async () => {
    await type(titleInput(), 'Preparar viaje');
    await type(stepInputs()[0], 'reservar hotel');

    const event = await key(stepInputs()[0], 'Enter');

    expect(event.defaultPrevented).toBe(true);
    expect(stepValues()).toEqual(['reservar hotel', '']);
    expect(store.create).not.toHaveBeenCalled();
  });

  it('Backspace in an empty step removes it', async () => {
    await type(titleInput(), 'Preparar viaje');
    await type(stepInputs()[0], 'reservar hotel');
    await key(stepInputs()[0], 'Enter');

    await key(stepInputs()[1], 'Backspace');

    expect(stepValues()).toEqual(['reservar hotel']);
  });

  it('pasting several lines creates one step per non-empty line', async () => {
    await type(titleInput(), 'Preparar viaje');

    await paste(stepInputs()[0], 'reservar hotel\r\n\r\nsacar billetes\n  hacer maleta  ');

    expect(stepValues()).toEqual(['reservar hotel', 'sacar billetes', 'hacer maleta']);
  });

  it('never goes past 100 steps when pasting', async () => {
    await type(titleInput(), 'Muchos');

    await paste(stepInputs()[0], Array.from({ length: 120 }, (_, i) => `Paso ${i}`).join('\n'));

    expect(stepInputs().length).toBe(100);
  });

  it('sends trimmed steps without blanks and folds after creating', async () => {
    await type(titleInput(), 'Montar mueble');
    await paste(stepInputs()[0], 'comprar\n');
    await key(stepInputs()[0], 'Enter');
    await key(stepInputs()[1], 'Enter');
    await type(stepInputs()[2], ' montar ');

    await submit();

    expect(store.create).toHaveBeenCalledWith({ title: 'Montar mueble', priority: 'medium', dueDate: null, checklist: ['comprar', 'montar'] });
    expect(titleInput().value).toBe('');
    expect(el.querySelector('.more')).toBeNull();
  });

  it('keeps everything typed when creating fails', async () => {
    store.create.mockRejectedValue(new Error('nope'));
    await type(titleInput(), 'Publicar versión');
    await type(stepInputs()[0], 'subir tag');

    await submit();

    expect(titleInput().value).toBe('Publicar versión');
    expect(stepValues()).toEqual(['subir tag']);
  });
});
