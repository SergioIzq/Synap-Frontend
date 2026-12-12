import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { recurrenceFor, recurrenceKind, weekdayOf } from '../../core/models';
import { RecurrencePickerComponent } from './recurrence-picker.component';

@Component({
  standalone: true,
  imports: [RecurrencePickerComponent],
  template: `<app-recurrence-picker [dueDate]="dueDate()" [(value)]="value" />`,
})
class HostComponent {
  readonly dueDate = signal<string | null>(null);
  readonly value = signal<string | null>(null);
}

/** tareas-recurrentes 2.2: el selector de repetición de una tarea. */
describe('RecurrencePickerComponent', () => {
  function render(dueDate: string | null, value: string | null = null) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.dueDate.set(dueDate);
    fixture.componentInstance.value.set(value);
    fixture.detectChanges();
    return fixture;
  }

  it('is disabled and says why while there is no due date', () => {
    const fixture = render(null);
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('p-select')?.classList.contains('p-disabled') || el.querySelector('.p-disabled')).toBeTruthy();
    expect(el.textContent).toContain('Pon una fecha límite para que se repita');
  });

  it('removing the due date removes the recurrence', () => {
    const fixture = render('2026-12-14', 'weekly:0');
    fixture.componentInstance.dueDate.set(null);
    fixture.detectChanges();

    expect(fixture.componentInstance.value()).toBeNull();
  });

  it('shows the day selector of the chosen kind', () => {
    const fixture = render('2026-12-14', 'monthly:14');
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('p-select').length).toBe(2);
  });

  it('proposes the day of the due date', () => {
    // El lunes 14 de diciembre de 2026.
    expect(weekdayOf('2026-12-14')).toBe(0);
    expect(weekdayOf('2026-12-20')).toBe(6);
    expect(recurrenceFor('weekly', '2026-12-17')).toBe('weekly:3');
    expect(recurrenceFor('monthly', '2026-12-15')).toBe('monthly:15');
    expect(recurrenceFor('monthly', '2026-12-31')).toBe('monthly:28');
    expect(recurrenceFor('daily', '2026-12-31')).toBe('daily');
    expect(recurrenceFor('none', '2026-12-31')).toBeNull();
  });

  it('reads the kind back from the stored value', () => {
    expect(recurrenceKind(null)).toBe('none');
    expect(recurrenceKind('daily')).toBe('daily');
    expect(recurrenceKind('weekly:2')).toBe('weekly');
    expect(recurrenceKind('monthly:9')).toBe('monthly');
  });
});
