import { NoteStatus, NoteType } from './note.model';
import { TaskSummary } from './task.model';

/** Por dónde llegó lo que está en la bandeja (specs/bandeja). */
export type InboxOrigin = 'telegram' | 'atajo';

/** «note» abarca notas, marcadores y snippets; «task», las tareas. */
export type InboxKind = 'note' | 'task';

/** Una entrada de GET /api/inbox. */
export interface InboxEntry {
  kind: InboxKind;
  id: string;
  /** El tipo de nota; null en una tarea. */
  noteType: NoteType | null;
  title: string | null;
  /** Fragmento del contenido de una nota; null en una tarea. */
  excerpt: string | null;
  /** La ruta del elemento («Casa › Baño»), o null sin elemento. */
  areaPath: string | null;
  origin: InboxOrigin;
  capturedAt: string;
}

/** GET /api/inbox. */
export interface InboxView {
  total: number;
  items: InboxEntry[];
}

export const INBOX_ORIGIN_LABELS: Record<InboxOrigin, string> = {
  telegram: 'Telegram',
  atajo: 'Atajo',
};

/** Lo que se enseña de una entrada: su título o, sin título, el fragmento. */
export function inboxEntryLabel(entry: InboxEntry): string {
  return entry.title?.trim() || entry.excerpt?.trim() || 'Sin título';
}

/** El icono de una entrada según su tipo. */
export function inboxEntryIcon(entry: InboxEntry): string {
  if (entry.kind === 'task') return 'pi pi-check-square';
  if (entry.noteType === 'bookmark') return 'pi pi-link';
  if (entry.noteType === 'codeSnippet') return 'pi pi-code';
  return 'pi pi-file';
}

/** La dirección del detalle de una entrada. */
export function inboxEntryLink(entry: InboxEntry): string[] {
  return entry.kind === 'task' ? ['/app/tareas', entry.id] : ['/app/notes', entry.id];
}

/** Un paso de la revisión semanal: lo que se enseña y cuántos hay en total. */
export interface ReviewStep<T> {
  items: T[];
  total: number;
}

/** Una nota del paso «Notas en curso o en pausa». */
export interface ReviewNote {
  id: string;
  title: string | null;
  excerpt: string;
  status: NoteStatus;
  statusChangedAt: string | null;
}

/** GET /api/review (specs/revision-semanal «Pasos de la revisión semanal»). */
export interface ReviewView {
  /** El día local del usuario, «yyyy-MM-dd». */
  date: string;
  lastCompletedAt: string | null;
  inbox: ReviewStep<InboxEntry>;
  overdue: ReviewStep<TaskSummary>;
  upcoming: ReviewStep<TaskSummary>;
  notes: ReviewStep<ReviewNote>;
}

/** GET /api/review/money (specs/revision-semanal «Paso Dinero de la revisión»). */
export interface ReviewMoney {
  status: 'not_connected' | 'needs_reconnect' | 'unavailable' | 'ok';
  /** Solo con «ok». */
  week?: {
    /** Lo gastado en los últimos 7 días, hoy incluido, y en los 7 anteriores. */
    lastDays: number;
    previousDays: number;
    changes: { category: string; current: number; previous: number }[];
    monthSpent: number;
    monthUsual: number;
    accounts: { name: string; firstNegativeOn: string; lowestBalance: number }[];
    budgets: { category: string; spent: number; limit: number }[];
    risingCategories: { category: string; spent: number; usual: number }[];
    priceIncreases: { concept: string; previousAmount: number; newAmount: number }[];
    charges: { concept: string; amount: number; day: string }[];
    /** Los puntos por revisar: ni los cargos ni las comparaciones cuentan. */
    points: number;
  };
  webUrl?: string;
}
