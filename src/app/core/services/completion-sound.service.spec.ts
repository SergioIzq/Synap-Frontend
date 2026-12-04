import { TestBed } from '@angular/core/testing';
import { COMPLETION_SOUND_STORAGE_KEY, CompletionSoundService } from './completion-sound.service';

describe('CompletionSoundService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('está activado por defecto', () => {
    expect(TestBed.inject(CompletionSoundService).enabled()).toBe(true);
  });

  it('recuerda la preferencia en el dispositivo', () => {
    TestBed.inject(CompletionSoundService).setEnabled(false);
    expect(localStorage.getItem(COMPLETION_SOUND_STORAGE_KEY)).toBe('false');

    TestBed.resetTestingModule();
    expect(TestBed.inject(CompletionSoundService).enabled()).toBe(false);
  });

  it('no lanza si el navegador no tiene Web Audio', () => {
    // jsdom no implementa AudioContext.
    expect(() => TestBed.inject(CompletionSoundService).play(true)).not.toThrow();
  });
});
