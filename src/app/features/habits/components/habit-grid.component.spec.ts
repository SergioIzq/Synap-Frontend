import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { HabitGridComponent } from './habit-grid.component';
import { HabitService } from '../../../core/services/api/habit.service';
import { Habit, habitGridWeeks } from '../../../core/models';

const habit: Habit = {
  id: 'h1',
  name: 'Leer',
  icon: null,
  color: 'green',
  frequency: 'daily',
  startTime: null,
  durationMinutes: null,
  days: [0, 1, 2, 3, 4, 5, 6],
  createdOn: '2026-12-01',
  archivedAt: null,
  scheduledToday: true,
  doneToday: false,
  currentStreak: 1,
  bestStreak: 1,
  completionRate: 50,
  checks: ['2026-12-16'],
};

/** habitos 2.3 - specs/habitos «Marcar un día pasado desde la cuadrícula». */
describe('HabitGridComponent', () => {
  let service: { setDay: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    service = { setDay: vi.fn(() => of({ ...habit, checks: ['2026-12-16', '2026-12-15'] })) };
    TestBed.configureTestingModule({ providers: [{ provide: HabitService, useValue: service }] });
  });

  function render() {
    const fixture = TestBed.createComponent(HabitGridComponent);
    fixture.componentRef.setInput('habit', habit);
    fixture.componentRef.setInput('today', '2026-12-17');
    fixture.componentRef.setInput('weeks', habitGridWeeks('2026-12-17', '2025-01-01'));
    fixture.componentRef.setInput('heading', 'Semanas');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('pinta 8 semanas y solo deja marcar hoy y los 7 días anteriores', () => {
    const el = render();

    expect(el.querySelectorAll('.cell')).toHaveLength(56);
    // Del 10 al 17 de diciembre: 8 días marcables.
    expect(el.querySelectorAll('button.cell')).toHaveLength(8);
    expect(el.querySelector('button.cell.done')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('dice el estado sin depender del color', () => {
    const el = render();
    const cell = (day: string) => el.querySelector(`.cell[title*="${day}"]`)!;

    expect(cell('16 de diciembre').getAttribute('aria-label')).toContain('cumplido');
    expect(cell('16 de diciembre').querySelector('.pi-check')).not.toBeNull();
    expect(cell('15 de diciembre').getAttribute('aria-label')).toContain('fallado');
    expect(cell('15 de diciembre').querySelector('.pi-times')).not.toBeNull();
    expect(cell('30 de noviembre').classList).toContain('before');
  });

  it('pulsar un día sin marcar lo marca', () => {
    const el = render();

    const yesterday = Array.from(el.querySelectorAll<HTMLButtonElement>('button.cell')).find((b) => b.classList.contains('missed') && b.title.includes('15'))!;
    yesterday.click();

    expect(service.setDay).toHaveBeenCalledWith('h1', '2026-12-15', true);
  });
});
