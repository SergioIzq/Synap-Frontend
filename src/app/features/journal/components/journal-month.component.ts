import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { JournalItem, WEEK_DAYS, addMonths, dayLabel, journalMood, monthDays, monthOf, parseDay } from '../../../core/models';

/** Un mes del diario, de lunes a domingo, con los días escritos y su ánimo (specs/diario «[FRONT] Página Diario»). */
@Component({
  selector: 'app-journal-month',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule],
  styles: [`
    .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.35rem; }
    h2 { margin: 0; font-size: var(--synap-text-md); }
    h2::first-letter { text-transform: uppercase; }
    .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.2rem; }
    .week { text-align: center; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
    button.day {
      display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0;
      border: 1px solid transparent; border-radius: var(--synap-radius-control);
      background: none; color: inherit; font: inherit; font-size: var(--synap-text-xs); line-height: 1.2; cursor: pointer;
    }
    button.day:hover:enabled { background: var(--p-content-hover-background); }
    button.day:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 1px; }
    button.day:disabled { opacity: 0.4; cursor: default; }
    button.written { background: var(--p-highlight-background); font-weight: 600; }
    button.today { border-color: var(--p-content-border-color); }
    button.selected { border-color: var(--p-primary-color); }
    .mark { height: 1.1rem; font-size: var(--synap-text-sm); }
  `],
  template: `
    <div class="head">
      <p-button icon="pi pi-chevron-left" size="small" severity="secondary" [text]="true" [rounded]="true"
        ariaLabel="Mes anterior" (onClick)="monthChange.emit(previous())" />
      <h2 aria-live="polite">{{ title() }}</h2>
      <p-button icon="pi pi-chevron-right" size="small" severity="secondary" [text]="true" [rounded]="true"
        ariaLabel="Mes siguiente" [disabled]="next() > thisMonth()" (onClick)="monthChange.emit(next())" />
    </div>
    <div class="grid">
      @for (day of weekDays; track day.value) {
        <span class="week" aria-hidden="true">{{ day.short }}</span>
      }
      @for (cell of cells(); track cell.day) {
        <button type="button" class="day" [style.grid-column-start]="cell.column"
          [class.written]="cell.written" [class.today]="cell.day === today()" [class.selected]="cell.day === selected()"
          [disabled]="cell.day > today()" [attr.aria-label]="cell.label" [attr.aria-pressed]="cell.day === selected()"
          [attr.aria-current]="cell.day === today() ? 'date' : null" (click)="daySelect.emit(cell.day)">
          {{ cell.number }}
          <span class="mark" aria-hidden="true">{{ cell.mark }}</span>
        </button>
      }
    </div>
  `,
})
export class JournalMonthComponent {
  /** «yyyy-MM». */
  readonly month = input.required<string>();
  readonly today = input.required<string>();
  readonly selected = input<string | null>(null);
  readonly items = input.required<ReadonlyMap<string, JournalItem>>();

  readonly monthChange = output<string>();
  readonly daySelect = output<string>();

  protected readonly weekDays = WEEK_DAYS;
  protected readonly previous = computed(() => addMonths(this.month(), -1));
  protected readonly next = computed(() => addMonths(this.month(), 1));
  protected readonly thisMonth = computed(() => monthOf(this.today()));
  protected readonly title = computed(() =>
    parseDay(`${this.month()}-01`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }),
  );

  protected readonly cells = computed(() => {
    const { offset, days } = monthDays(this.month());
    return days.map((day, index) => {
      const item = this.items().get(day);
      const mood = journalMood(item?.mood ?? null);
      return {
        day,
        number: index + 1,
        column: index === 0 ? offset + 1 : null,
        written: !!item,
        mark: item ? (mood?.face ?? '•') : '',
        label: dayLabel(day) + (item ? `, escrito${mood ? `, ${mood.label.toLowerCase()}` : ''}` : ''),
      };
    });
  });
}
