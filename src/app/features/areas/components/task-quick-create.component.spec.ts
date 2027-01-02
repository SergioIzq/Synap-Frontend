import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { HabitService } from '../../../core/services/api/habit.service';
import { PlanService } from '../../../core/services/api/plan.service';
import { CalendarService } from '../../calendar/services/calendar.service';
import { CalendarStore } from '../../calendar/store/calendar.store';
import { AreasStore } from '../store/areas.store';
import { AreaTasksStore } from '../store/area-tasks.store';
import { TaskQuickCreateComponent } from './task-quick-create.component';

/** crear-tarea-con-checklist tareas 2.2 y 2.3: el formulario ampliado y las teclas de los pasos. */
describe('TaskQuickCreateComponent', () => {
  let fixture: ComponentFixture<TaskQuickCreateComponent>;
  let store: { create: ReturnType<typeof vi.fn>; saving: ReturnType<typeof signal<boolean>> };
  let el: HTMLElement;
  const calendars = signal<unknown[]>([]);
  const firstSlot = vi.fn();
  const reserveBlock = vi.fn();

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
    localStorage.clear();
    calendars.set([{ id: 'personal', name: 'Personal', enabled: true, areaId: null }]);
    reserveBlock.mockReset();
    firstSlot.mockReset().mockReturnValue(of({ slot: { startUtc: '2027-01-14T10:00:00Z', endUtc: '2027-01-14T11:30:00Z', afterDueDate: false }, calendar: null }));
    store = { create: vi.fn().mockResolvedValue({ id: 't1', areaId: 'web' }), saving: signal(false) };
    TestBed.configureTestingModule({
      imports: [TaskQuickCreateComponent],
      providers: [
        MessageService,
        { provide: AreaTasksStore, useValue: store },
        { provide: AreasStore, useValue: { rootIdOf: () => 'montrel', ensureLoaded: async () => undefined } },
        { provide: CalendarStore, useValue: { calendars, loadCalendars: vi.fn().mockResolvedValue(undefined) } },
        { provide: CalendarService, useValue: { reserveBlock, listEvents: () => of({ isSuccess: true, value: { events: [] } }) } },
        { provide: PlanService, useValue: { firstSlot } },
        { provide: HabitService, useValue: { occurrences: () => of([]) } },
      ],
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

  /** planificar-al-crear-tarea 2.7 (specs/tareas «Ofrecer planificar al crear»). */
  describe('planificar al crear', () => {
    const option = () => el.querySelector<HTMLInputElement>('app-plan-on-create input');
    const dialogButton = (label: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.p-dialog button')).find((b) => b.textContent!.trim() === label);

    async function fill(dueDate = '2027-01-15', minutes: number | null = 90): Promise<void> {
      await type(titleInput(), 'Preparar la demo');
      fixture.componentInstance['dueDate'].set(dueDate);
      fixture.componentInstance['estimatedMinutes'].set(minutes);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    afterEach(() => fixture.destroy());

    it('solo aparece con fecha límite, duración y un calendario activo', async () => {
      await fill('', 90);
      expect(option()).toBeNull();
      await fill('2027-01-15', null);
      expect(option()).toBeNull();
      await fill();
      expect(option()!.checked).toBe(true);
      calendars.set([{ id: 'personal', enabled: false }]);
      fixture.detectChanges();
      expect(option()).toBeNull();
    });

    it('tras crear propone el hueco y «Ahora no» no reserva nada', async () => {
      await fill();
      await submit();

      expect(store.create).toHaveBeenCalledOnce();
      expect(firstSlot).toHaveBeenCalledWith(expect.objectContaining({ minutes: 90, dueDate: '2027-01-15' }));
      expect(titleInput().value).toBe('');
      dialogButton('Ahora no')!.click();
      await fixture.whenStable();
      expect(reserveBlock).not.toHaveBeenCalled();
    });

    it('si falla la reserva se reintenta el mismo bloque sin crear otra tarea', async () => {
      reserveBlock.mockReturnValue(throwError(() => new Error('x')));
      await fill();
      await submit();
      const dialog = fixture.componentInstance['blockDialog']();
      await dialog['save']();
      expect(dialog['error']()).toBeTruthy();
      expect(dialog['visible']()).toBe(true);
      await dialog['save']();

      expect(reserveBlock.mock.calls[1]).toEqual(reserveBlock.mock.calls[0]);
      expect(reserveBlock.mock.calls[0][0]).toBe('t1');
      expect(store.create).toHaveBeenCalledOnce();
    });

    it('desmarcarla se recuerda y no abre nada', async () => {
      await fill();
      option()!.click();
      await submit();
      expect(firstSlot).not.toHaveBeenCalled();

      await fill();
      expect(option()!.checked).toBe(false);
    });

    it('si la creación falla no se abre el diálogo', async () => {
      store.create.mockRejectedValue(new Error('x'));
      await fill();
      await submit();
      expect(firstSlot).not.toHaveBeenCalled();
      expect(titleInput().value).toBe('Preparar la demo');
    });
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
