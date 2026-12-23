import { NoteType } from './note.model';

/** One per outcome (byok-groq-and-settings design.md Decision 4). */
export type AssistantAnswerStatus =
  | 'ok'
  | 'noRelevantNotes'
  | 'keyMissing'
  | 'invalidKey'
  | 'rateLimited'
  | 'unavailable'
  /** A bookmark can't be asked about yet: only its link is stored (scoped-assistant). */
  | 'scopeUnsupported';

export interface AssistantSource {
  id: string;
  /** The note's title, or a content preview when it has none. */
  title: string;
}

/** What the assistant did while answering (assistant-agent-foundations design.md Decision 9). */
export type AssistantActionType =
  | 'noteCreated'
  | 'tagsAdded'
  | 'memorySaved'
  | 'reminderCreated'
  | 'calendarRead'
  | 'journalRead'
  | 'taskCreated'
  | 'tasksRead'
  | 'dayPlanned'
  | 'financesRead';

export interface AssistantAction {
  type: AssistantActionType;
  /** Note actions: the created or tagged note. */
  noteId?: string | null;
  title?: string | null;
  tags?: string[] | null;
  /** memorySaved: the remembered fact. reminderCreated: what will be recalled. */
  text?: string | null;
  /** reminderCreated: the resolved moment in UTC, shown in local time (assistant-reminders). */
  dueAt?: string | null;
  /** reminderCreated: the stored recurrence, null for a one-off. */
  recurrence?: string | null;
  /** taskCreated: la tarea, para enlazar a su detalle. */
  taskId?: string | null;
  /** dayPlanned: el día (yyyy-MM-dd) y, si el plan se limitó a uno, el ámbito. */
  day?: string | null;
  areaId?: string | null;
}

export interface AssistantAnswer {
  answer: string;
  sourceNoteIds: string[];
  /** May be missing when talking to an older backend. */
  sources?: AssistantSource[];
  grounded: boolean;
  status: AssistantAnswerStatus;
  /** Scoped answers only: the note(s) were cut down to fit, so only part was used. */
  partialContext?: boolean | null;
  /** Scoped answers only: what the answer is about. */
  scope?: { noteId?: string | null; tag?: string | null } | null;
  /** Missing from older backends and from answers stored before actions existed: read as none. */
  actions?: AssistantAction[] | null;
}

/**
 * What the assistant is being asked about (scoped-assistant): the whole vault, one note or one
 * tag. `title`/`noteType` are only for display - the API only needs the id.
 */
export type AssistantScope =
  | { kind: 'global' }
  | { kind: 'note'; noteId: string; title?: string; noteType?: NoteType }
  | { kind: 'tag'; tag: string };

export const GLOBAL_SCOPE: AssistantScope = { kind: 'global' };

/** Identifies a scope's conversation: `global`, `note:<id>` or `tag:<name>`. */
export function scopeKey(scope: AssistantScope): string {
  switch (scope.kind) {
    case 'global':
      return 'global';
    case 'note':
      return `note:${scope.noteId}`;
    case 'tag':
      return `tag:${scope.tag}`;
  }
}

/** An earlier question and answer of the same conversation, sent for follow-up questions. */
export interface AssistantTurn {
  question: string;
  answer: string;
}

export interface ChatMessage {
  question: string;
  answer: AssistantAnswer | null;
  pending: boolean;
}

/** Statuses whose fix is in Settings, so the answer offers a link there. */
export const SETTINGS_FIXABLE_STATUSES: readonly AssistantAnswerStatus[] = ['keyMissing', 'invalidKey'];
