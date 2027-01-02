import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export const COMPLETION_SOUND_STORAGE_KEY = 'synap.completion-sound';

/** Notas (Hz) de cada sonido: dos ascendentes al marcar; arpegio de do mayor al completar. */
const CHECK_NOTES = [784, 1047];
const ALL_DONE_NOTES = [523, 659, 784, 1047];

/**
 * Sonido al marcar ítems de la checklist (specs/tareas «[FRONT] Sonido al marcar ítems de la
 * checklist»). Se sintetiza con Web Audio API, sin ficheros. La preferencia se guarda en este
 * dispositivo, como el tema, y está activada por defecto.
 */
@Injectable({ providedIn: 'root' })
export class CompletionSoundService {
  private readonly window = inject(DOCUMENT).defaultView;
  private context: AudioContext | null = null;

  private readonly _enabled = signal(this.readStored());
  readonly enabled = this._enabled.asReadonly();

  setEnabled(enabled: boolean): void {
    this._enabled.set(enabled);
    try {
      this.window?.localStorage.setItem(COMPLETION_SOUND_STORAGE_KEY, String(enabled));
    } catch {
      // Sin almacenamiento (modo privado): la elección vale para esta sesión.
    }
  }

  /** Prepara el audio durante un gesto del usuario, para poder sonar más tarde sin él. */
  prepare(): void {
    if (!this._enabled()) return;
    try {
      this.context ??= new AudioContext();
      void this.context.resume();
    } catch {
      // Sin Web Audio no habrá sonido.
    }
  }

  /** Suena al marcar un ítem; `allDone` si con él quedan todos marcados (sonido más largo). */
  play(allDone: boolean): void {
    if (!this._enabled()) return;
    try {
      // Perezoso: se crea en el primer clic, así el navegador permite el audio.
      this.context ??= new AudioContext();
      const ctx = this.context;
      void ctx.resume();
      const notes = allDone ? ALL_DONE_NOTES : CHECK_NOTES;
      const step = allDone ? 0.09 : 0.07;
      notes.forEach((freq, i) => {
        const start = ctx.currentTime + i * step;
        const length = i === notes.length - 1 ? (allDone ? 0.45 : 0.2) : 0.15;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        // Ataque rápido y caída exponencial: sin clics.
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.2, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + length);
      });
    } catch {
      // Sin Web Audio: se marca igual, sin sonido.
    }
  }

  private readStored(): boolean {
    try {
      return this.window?.localStorage.getItem(COMPLETION_SOUND_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  }
}
