/** The "ai" block of GET /api/settings - never contains the key itself, only a masked form. */
export interface AiSettings {
  hasGroqKey: boolean;
  groqKeyMasked: string | null;
  groqKeyUpdatedAt: string | null;
  /** Null means the server's default model is used. */
  groqModel: string | null;
  defaultGroqModel: string;
}

/** GET /api/settings/ai-usage: lo que ha gastado hoy el asistente (specs/user-settings). */
export interface AiUsage {
  day: string;
  requests: number;
  inputTokens: number;
  /** Incluidos en `inputTokens`. */
  cachedTokens: number;
  outputTokens: number;
  models: AiModelUsage[];
}

export interface AiModelUsage {
  model: string;
  requests: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  /** Null si Groq no ha comunicado ningún límite que siga vigente. */
  limit: { total: number; remaining: number; resetsAt: string } | null;
}

/** A chat model the user's key can use (specs/user-settings "Choose the assistant model"). */
export interface LlmModel {
  id: string;
  /** Whether the assistant can perform actions (create notes, tag, remember) with it. */
  supportsActions: boolean;
}

/**
 * The "briefing" block of GET /api/settings (specs/briefing). `canBeDelivered` is false when no
 * Telegram chat is linked, which is the only part of a briefing not arriving that the user can
 * fix themselves.
 */
export interface BriefingSettings {
  enabled: boolean;
  /** The local hour it arrives, 0-23. Null when one was never chosen. */
  hour: number | null;
  canBeDelivered: boolean;
}

/**
 * A connected CalDAV calendar (specs/calendar-integration).
 * Deliberately holds no credential of any kind: the API only ever says whether one is connected,
 * which form it is and since when (specs/calendar-integration "Stored calendar credentials are never disclosed").
 */
export interface CalendarConnectionStatus {
  provider: string;
  account: string;
  connectedAt: string;
  needsReconnect: boolean;
  needsReconnectSince: string | null;
  lastSyncedAt: string | null;
}

/** The "calendar" block of GET /api/settings. `connection` is null when nothing is connected. */
export interface CalendarSettings {
  connection: CalendarConnectionStatus | null;
}

/**
 * El bloque «weeklyReview» de GET /api/settings (specs/revision-semanal «Aviso semanal por
 * Telegram»). `day` va de 0 (domingo) a 6 (sábado), como `Date.getDay()`.
 */
export interface WeeklyReviewSettings {
  enabled: boolean;
  day: number | null;
  hour: number | null;
  canBeDelivered: boolean;
}

/** La conexión con Kash (specs/conexion-kash): del token, solo sus cuatro últimos caracteres. */
export interface KashSettings {
  /** False si este despliegue no tiene Kash: entonces no se ofrece. */
  available: boolean;
  connection: { tokenLast4: string; connectedAt: string; needsReconnect: boolean; inBriefing: boolean; inAssistant: boolean } | null;
}

export interface UserSettings {
  email: string;
  ai: AiSettings;
  briefing: BriefingSettings;
  calendar?: CalendarSettings;
  weeklyReview?: WeeklyReviewSettings;
  kash?: KashSettings;
}
