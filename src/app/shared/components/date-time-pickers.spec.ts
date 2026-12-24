import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePickerComponent } from './date-picker.component';
import { TimePickerComponent, parseTime } from './time-picker.component';

describe('Selectores de fecha y hora', () => {
  let fixture: ComponentFixture<DatePickerComponent | TimePickerComponent>;
  const field = () => (fixture.nativeElement as HTMLElement).querySelector('input')!;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Como un teclado: PrimeNG solo atiende lo escrito tras un keydown. */
  async function type(text: string): Promise<void> {
    field().dispatchEvent(new Event('focus'));
    field().dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));
    field().value = text;
    field().dispatchEvent(new Event('input'));
    await settle();
  }

  async function blur(): Promise<void> {
    field().dispatchEvent(new Event('blur'));
    await settle();
  }

  beforeEach(() => {
    // jsdom no trae matchMedia y el desplegable de PrimeNG lo usa.
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });

  afterEach(() => {
    fixture?.destroy();
    vi.unstubAllGlobals();
  });

  describe('fecha', () => {
    async function render(value: string, inputs: Record<string, unknown> = {}): Promise<DatePickerComponent> {
      const created = TestBed.createComponent(DatePickerComponent);
      fixture = created;
      Object.entries({ value, ...inputs }).forEach(([name, input]) => created.componentRef.setInput(name, input));
      await settle();
      return created.componentInstance;
    }

    it('muestra el día en español y sigue los cambios de fuera', async () => {
      await render('2027-01-14');
      expect(field().value).toBe('14/01/2027');
      fixture.componentRef.setInput('value', '');
      await settle();
      expect(field().value).toBe('');
    });

    it('se puede escribir sin que se reescriba lo que falta', async () => {
      const picker = await render('2027-01-14');
      await type('1/2/202');
      expect(picker.value()).toBe('');
      expect(field().value).toBe('1/2/202');
      await type('1/2/2027');
      expect(picker.value()).toBe('2027-02-01');
      expect(field().value).toBe('1/2/2027');
      await blur();
      expect(field().value).toBe('01/02/2027');
    });

    it('se puede vaciar', async () => {
      const picker = await render('2027-01-14');
      await type('');
      expect(picker.value()).toBe('');
    });

    it('con mínimo, una fecha anterior escrita es la que cuenta', async () => {
      const picker = await render('2027-01-14', { min: '2027-01-10' });
      await type('05/01/2027');
      expect([picker.value(), field().value]).toEqual(['2027-01-05', '05/01/2027']);
    });
  });

  describe('hora', () => {
    let committed: string[];

    async function render(value: string): Promise<TimePickerComponent> {
      const created = TestBed.createComponent(TimePickerComponent);
      fixture = created;
      committed = [];
      created.componentInstance.committed.subscribe((time) => committed.push(time));
      created.componentRef.setInput('value', value);
      await settle();
      return created.componentInstance;
    }

    const key = (code: string) => {
      const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
      field().dispatchEvent(event);
      return event;
    };

    /** Escribir abre la lista; Tab la cierra y elige lo resaltado, que PrimeNG cambia con un temporizador. */
    async function leave(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 5));
      await settle();
      key('Tab');
      await settle();
      await blur();
    }

    it('entiende las formas habituales de escribirla', () => {
      expect(['9', '930', '9.30', '09:30', '21h', '0:05', '1030'].map(parseTime)).toEqual(['09:00', '09:30', '09:30', '09:30', '21:00', '00:05', '10:30']);
      expect(['', '24:00', '10:3', '10:60', 'ayer', '12345'].map(parseTime)).toEqual(['', '', '', '', '', '']);
    });

    it('vale desde que lo escrito es una hora y se confirma una vez al salir', async () => {
      const picker = await render('09:00');
      await type('10:3');
      expect([picker.value(), field().value]).toEqual(['', '10:3']);
      await type('10:37');
      expect(picker.value()).toBe('10:37');
      expect(committed).toEqual([]);
      await leave();
      expect(committed).toEqual(['10:37']);
    });

    it('completa lo escrito al salir', async () => {
      const picker = await render('');
      await type('930');
      await leave();
      expect([picker.value(), field().value]).toEqual(['09:30', '09:30']);
    });

    it('lo que no es una hora vuelve a la que había; vaciarla sí vale', async () => {
      const picker = await render('09:00');
      await type('nada');
      await leave();
      expect([picker.value(), field().value, committed.length]).toEqual(['09:00', '09:00', 0]);
      await type('');
      await leave();
      expect([picker.value(), committed]).toEqual(['', ['']]);
    });

    it('elegir en la lista la confirma', async () => {
      const picker = await render('09:00');
      field().focus();
      field().click();
      await settle();
      Array.from(document.querySelectorAll<HTMLElement>('.p-select-option')).find((o) => o.textContent!.trim() === '11:45')!.click();
      await settle();
      await blur();
      expect([picker.value(), committed]).toEqual(['11:45', ['11:45']]);
    });

    it('con la lista cerrada, Intro confirma y deja que se envíe el formulario', async () => {
      const picker = await render('09:00');
      await type('830');
      expect(key('Enter').defaultPrevented).toBe(true);
      await settle();
      expect([picker.value(), field().value]).toEqual(['08:30', '08:30']);
      expect(key('Enter').defaultPrevented).toBe(false);
      expect(picker['select']().overlayVisible()).toBe(false);
    });

    it('la lista ofrece los cuartos de hora y la elegida', async () => {
      const picker = await render('10:07');
      expect(picker['options']()).toHaveLength(97);
      expect(picker['options']().slice(40, 43)).toEqual(['10:00', '10:07', '10:15']);
    });
  });
});
