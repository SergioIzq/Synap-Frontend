import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { JOURNAL_MIN_QUERY, JournalEntry, JournalItem, JournalMood, isDay, monthDays, monthOf } from '../../../core/models';
import { JournalService } from '../../../core/services/api/journal.service';
import { apiErrorMessage } from '../../../core/utils/http-errors';

/**
 * El diario (diario design.md D5): el día abierto con su borrador, el mes a la vista y la búsqueda.
 * Lo provee la página, así que se va con ella. Cada lectura descarta las respuestas de otra anterior.
 */
@Injectable()
export class JournalStore {
  private readonly service = inject(JournalService);

  /** El día local de hoy del usuario, según la API. */
  readonly today = signal<string | null>(null);

  readonly day = signal<string | null>(null);
  readonly entry = signal<JournalEntry | null>(null);
  readonly dayReady = signal(false);
  readonly dayError = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly busy = signal(false);

  /** El borrador. */
  readonly text = signal('');
  readonly mood = signal<JournalMood | null>(null);
  readonly dirty = computed(
    () => this.dayReady() && (this.text().trim() !== (this.entry()?.text ?? '') || this.mood() !== (this.entry()?.mood ?? null)),
  );

  /** «yyyy-MM». */
  readonly month = signal<string | null>(null);
  readonly items = signal<ReadonlyMap<string, JournalItem>>(new Map());
  readonly monthError = signal<string | null>(null);

  /** Null mientras no hay búsqueda o aún no ha respondido. */
  readonly results = signal<JournalItem[] | null>(null);
  readonly searchError = signal<string | null>(null);

  private dayRequest = 0;
  private monthRequest = 0;
  private searchRequest = 0;

  /** Abre un día; sin día, o con uno futuro o que no existe, abre hoy. Sustituye el borrador. */
  async open(wanted: string | null): Promise<void> {
    const request = ++this.dayRequest;
    this.dayReady.set(false);
    this.dayError.set(null);
    this.saveError.set(null);
    this.day.set(null);
    try {
      // El día de hoy lo dice la API, con la zona horaria del usuario.
      const today = this.today() ?? (await firstValueFrom(this.service.list())).today;
      if (request !== this.dayRequest) return;
      this.today.set(today);
      const day = isDay(wanted) && wanted < today ? wanted : today;
      this.day.set(day);
      if (this.month() !== monthOf(day)) void this.showMonth(monthOf(day));

      const view = await firstValueFrom(this.service.get(day));
      if (request !== this.dayRequest) return;
      this.today.set(view.today);
      // Se abrió «hoy» y ya ha pasado la medianoche: hoy es otro día.
      if (day === today && wanted !== day && view.today !== day) return this.open(wanted);
      this.setEntry(view.entry);
      this.dayReady.set(true);
    } catch (err) {
      if (request === this.dayRequest) this.dayError.set(apiErrorMessage(err, 'No se pudo cargar la entrada.'));
    }
  }

  async showMonth(month: string): Promise<void> {
    const request = ++this.monthRequest;
    if (month !== this.month()) this.items.set(new Map());
    this.month.set(month);
    this.monthError.set(null);
    const { days } = monthDays(month);
    try {
      const view = await firstValueFrom(this.service.list({ from: days[0], to: days[days.length - 1] }));
      if (request === this.monthRequest) this.items.set(new Map(view.items.map((item) => [item.day, item])));
    } catch (err) {
      if (request === this.monthRequest) this.monthError.set(apiErrorMessage(err, 'No se pudo cargar el mes.'));
    }
  }

  /** Vuelve a leer lo que se ve, sin tocar un borrador con cambios. */
  async refresh(wanted: string | null): Promise<void> {
    const month = this.month();
    await Promise.all([month ? this.showMonth(month) : null, this.dirty() ? null : this.open(wanted)]);
  }

  /** Si falla, `saveError` lo explica y el borrador se conserva. */
  async save(): Promise<boolean> {
    const day = this.day()!;
    const input = { text: this.text().trim(), mood: this.mood() };
    return this.change(day, this.service.save(day, input), 'No se pudo guardar la entrada.', (entry) => {
      if (this.day() === day) this.entry.set(entry);
      this.setItem(day, { day, mood: entry.mood, excerpt: entry.text });
    });
  }

  async remove(): Promise<boolean> {
    const day = this.day()!;
    return this.change(day, this.service.delete(day), 'No se pudo borrar la entrada.', () => {
      if (this.day() === day) this.setEntry(null);
      this.setItem(day, null);
      this.results.update((list) => list?.filter((item) => item.day !== day) ?? null);
    });
  }

  async search(text: string): Promise<void> {
    const request = ++this.searchRequest;
    this.searchError.set(null);
    if (text.trim().length < JOURNAL_MIN_QUERY) {
      this.results.set(null);
      return;
    }
    try {
      const found = await firstValueFrom(this.service.search(text.trim()));
      if (request === this.searchRequest) this.results.set(found);
    } catch (err) {
      if (request !== this.searchRequest) return;
      this.results.set(null);
      this.searchError.set(apiErrorMessage(err, 'No se pudo buscar en el diario.'));
    }
  }

  private setEntry(entry: JournalEntry | null): void {
    this.entry.set(entry);
    this.text.set(entry?.text ?? '');
    this.mood.set(entry?.mood ?? null);
  }

  private setItem(day: string, item: JournalItem | null): void {
    if (this.month() !== monthOf(day)) return;
    this.items.update((items) => {
      const next = new Map(items);
      if (item) next.set(day, item);
      else next.delete(day);
      return next;
    });
  }

  private async change<T>(day: string, request: Observable<T>, fallback: string, done: (value: T) => void): Promise<boolean> {
    this.busy.set(true);
    this.saveError.set(null);
    try {
      done(await firstValueFrom(request));
      return true;
    } catch (err) {
      if (this.day() === day) this.saveError.set(apiErrorMessage(err, fallback));
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
