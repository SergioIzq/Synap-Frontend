import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { AssistantService } from '../../../core/services/api/assistant.service';
import { NoteService } from '../../../core/services/api/note.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AssistantAnswer, Note, NoteType } from '../../../core/models';
import { AuthStore } from '../../../core/stores/auth.store';
import { SettingsStore } from '../../settings/store/settings.store';
import { AssistantStore } from '../store/assistant.store';
import { AssistantPage, actionChip, noteLabel, quickActions, scopeToken } from './assistant.page';
import { formatDateTime } from '../../../core/utils/dates';

const note = (id: string, type: NoteType = 'text', title: string | null = 'Arreglo CORS'): Note => ({
  id,
  title,
  content: 'Reinicia la API con **LocalhostPolicy**.',
  type,
  status: null,
  createdAt: '',
  updatedAt: '',
  tags: [],
  metadataTitle: null,
  metadataDescription: null,
  metadataImageUrl: null,
});

const answer = (extra: Partial<AssistantAnswer> = {}): AssistantAnswer => ({
  answer: 'respuesta',
  sourceNoteIds: [],
  grounded: true,
  status: 'ok',
  ...extra,
});

describe('assistant page helpers', () => {
  it('detects the "@" / "#" token being typed at the end', () => {
    expect(scopeToken('¿qué dice @cors')).toEqual({ trigger: '@', text: 'cors', start: 10 });
    expect(scopeToken('#')).toEqual({ trigger: '#', text: '', start: 0 });
    expect(scopeToken('correo@dominio')).toBeNull();
    expect(scopeToken('@cors y más')).toBeNull();
  });

  it('labels a note by title, or by a short plain preview', () => {
    expect(noteLabel({ title: ' CORS ', content: 'x' })).toBe('CORS');
    expect(noteLabel({ title: null, content: '# Título\n**negrita**' })).toBe('Título negrita');
    expect(noteLabel({ title: null, content: 'a'.repeat(80) })).toBe(`${'a'.repeat(60)}…`);
  });

  it('offers quick actions suited to the scope', () => {
    expect(quickActions({ kind: 'global' })).toEqual([]);
    expect(quickActions({ kind: 'note', noteId: 'n', noteType: 'text' })).toEqual(['Resume esta nota', '¿Cuáles son los puntos clave?']);
    expect(quickActions({ kind: 'note', noteId: 'n', noteType: 'codeSnippet' })).toContain('Explícame este código paso a paso');
    expect(quickActions({ kind: 'note', noteId: 'n', noteType: 'bookmark' })).toEqual([]);
    expect(quickActions({ kind: 'tag', tag: 'python' })).toContain('Resume lo que sé sobre #python');
  });
});

describe('action chips', () => {
  it('describes each action type and links it to its note or to Memoria', () => {
    expect(actionChip({ type: 'noteCreated', noteId: 'n1', title: 'Renovar SSL' })).toEqual({
      label: 'Nota creada: Renovar SSL',
      icon: 'pi pi-file-plus',
      link: ['/app/notes', 'n1'],
    });
    expect(actionChip({ type: 'tagsAdded', noteId: 'n2', title: 'Volúmenes', tags: ['docker'] })).toMatchObject({
      label: 'Etiqueta #docker añadida a Volúmenes',
      icon: 'pi pi-tag',
      link: ['/app/notes', 'n2'],
    });
    expect(actionChip({ type: 'tagsAdded', noteId: 'n2', title: null, tags: ['a', 'b'] }).label).toBe(
      'Etiquetas #a #b añadidas a una nota',
    );
    expect(actionChip({ type: 'memorySaved', text: 'prefiero respuestas cortas' })).toEqual({
      label: 'Recordado: prefiero respuestas cortas',
      icon: 'pi pi-lightbulb',
      link: ['/app/settings'],
      fragment: 'memoria',
    });
  });

  it('shows a created reminder with its moment and links it to Recordatorios', () => {
    const chip = actionChip({
      type: 'reminderCreated',
      text: 'Renovar el certificado SSL',
      dueAt: '2026-10-03T07:00:00Z',
    });

    expect(chip.icon).toBe('pi pi-bell');
    expect(chip.link).toEqual(['/app/reminders']);
    expect(chip.label).toContain('Recordatorio creado: Renovar el certificado SSL');
    // The exact moment, in the reader's own timezone, so a wrong date is obvious.
    expect(chip.label).toContain(formatDateTime('2026-10-03T07:00:00Z'));
  });

  it('says when a created reminder repeats', () => {
    const chip = actionChip({
      type: 'reminderCreated',
      text: 'Revisar copias',
      dueAt: '2026-10-05T07:00:00Z',
      recurrence: 'weekly:0',
    });

    expect(chip.label).toContain('Todos los lunes');
  });

  it('describes a reminder with no moment without an empty tail', () => {
    const chip = actionChip({ type: 'reminderCreated', text: 'Algo' });

    expect(chip.label).toBe('Recordatorio creado: Algo');
  });

  it('shows a calendar read action with the period text and no link', () => {
    const chip = actionChip({ type: 'calendarRead', text: 'Calendario consultado: mañana' });

    expect(chip.label).toBe('Calendario consultado: mañana');
    expect(chip.icon).toBe('pi pi-calendar');
    expect(chip.link).toBeUndefined();
  });

  it('muestra la lectura del diario con el periodo y sin enlace', () => {
    const chip = actionChip({ type: 'journalRead', text: 'Diario consultado: del 14 al 20 de diciembre' });

    expect(chip.label).toBe('Diario consultado: del 14 al 20 de diciembre');
    expect(chip.link).toBeUndefined();
  });

  it('enlaza la tarea creada a su detalle', () => {
    const chip = actionChip({ type: 'taskCreated', taskId: 't1', title: 'Preparar la demo' });

    expect(chip.label).toBe('Tarea creada: Preparar la demo');
    expect(chip.link).toEqual(['/app/tareas', 't1']);
  });

  it('muestra la consulta de tareas sin enlace', () => {
    const chip = actionChip({ type: 'tasksRead', text: 'Tareas consultadas: en Montrel' });

    expect(chip.label).toBe('Tareas consultadas: en Montrel');
    expect(chip.link).toBeUndefined();
  });

  it('muestra la consulta de finanzas sin enlace', () => {
    const chip = actionChip({ type: 'financesRead', text: 'Finanzas consultadas: Restaurantes, noviembre' });

    expect(chip.label).toBe('Finanzas consultadas: Restaurantes, noviembre');
    expect(chip.link).toBeUndefined();
  });

  it('enlaza el plan a «Planificar» en su día y ámbito, y dice «todos» si no se limitó', () => {
    const text = 'Plan propuesto: miércoles 23 de diciembre';
    const chip = actionChip({ type: 'dayPlanned', text, day: '2026-12-23', areaId: 'montrel' });

    expect(chip.label).toBe(text);
    expect(chip.link).toEqual(['/app/hoy/planificar']);
    expect(chip.queryParams).toEqual({ dia: '2026-12-23', ambito: 'montrel' });
    expect(actionChip({ type: 'dayPlanned', text, day: '2026-12-23' }).queryParams).toEqual({ dia: '2026-12-23', ambito: 'todos' });
  });
});

describe('AssistantPage scopes', () => {
  let ask: ReturnType<typeof vi.fn>;
  let getById: ReturnType<typeof vi.fn>;
  let search: ReturnType<typeof vi.fn>;
  let warn: ReturnType<typeof vi.fn>;

  async function open(url: string) {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AssistantPage);
    await settle(harness);
    return harness;
  }

  async function settle(harness: RouterTestingHarness) {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      harness.detectChanges();
    }
  }

  const text = (harness: RouterTestingHarness) => harness.routeNativeElement!.textContent ?? '';
  const buttons = (harness: RouterTestingHarness) =>
    [...harness.routeNativeElement!.querySelectorAll('button')].map((b) => b.textContent?.trim()).filter(Boolean);

  beforeEach(() => {
    localStorage.clear();
    ask = vi.fn(() => of(answer()));
    getById = vi.fn((id: string) => of(note(id)));
    search = vi.fn(() => of({ items: [note('n1'), note('b1', 'bookmark', 'Un enlace')], page: 1, pageSize: 8, totalCount: 2 }));
    warn = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'assistant', component: AssistantPage }]),
        provideNoopAnimations(),
        { provide: AssistantService, useValue: { ask } },
        { provide: NoteService, useValue: { getById, search, listTags: vi.fn(() => of(['docker', 'python'])) } },
        { provide: NotificationService, useValue: { warn, success: vi.fn(), error: vi.fn() } },
        { provide: AuthStore, useValue: { userId: signal('user-a') } },
        {
          provide: SettingsStore,
          useValue: { load: vi.fn(() => Promise.resolve()), loaded: signal(true), hasGroqKey: signal(true) },
        },
      ],
    });
  });

  it('opens a note scope from the URL with its title and quick actions', async () => {
    const harness = await open('/assistant?note=n1');

    expect(text(harness)).toContain('Sobre: Arreglo CORS');
    expect(buttons(harness)).toEqual(expect.arrayContaining(['Resume esta nota', '¿Cuáles son los puntos clave?']));
    expect(buttons(harness)).not.toContain('Explícame este código paso a paso');
  });

  it('offers the code explanation for a code note and asks within the scope', async () => {
    getById.mockReturnValue(of(note('c1', 'codeSnippet')));
    const harness = await open('/assistant?note=c1');
    const explain = [...harness.routeNativeElement!.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Explícame este código'),
    )!;

    explain.click();
    await settle(harness);

    expect(ask).toHaveBeenCalledWith('Explícame este código paso a paso', expect.objectContaining({ kind: 'note', noteId: 'c1' }), []);
  });

  it('opens a tag scope from the URL', async () => {
    const harness = await open('/assistant?tag=python');

    expect(text(harness)).toContain('Sobre: #python');
    expect(buttons(harness)).toContain('Resume lo que sé sobre #python');
  });

  it('removing the scope goes back to the global conversation', async () => {
    const harness = await open('/assistant?tag=python');
    const page = harness.routeDebugElement!.componentInstance as { clearScope(): void };

    page.clearScope();
    await settle(harness);

    expect(TestBed.inject(Router).url).toBe('/assistant');
    expect(TestBed.inject(AssistantStore).scope()).toEqual({ kind: 'global' });
    expect(text(harness)).not.toContain('Sobre:');
  });

  it('a deleted note is announced, its conversation dropped, and the global scope restored', async () => {
    localStorage.setItem(
      'synap.chat.user-a',
      JSON.stringify({ v: 2, conversations: { 'note:gone': { messages: [{ question: 'q', answer: answer(), pending: false }], updatedAt: 1 } } }),
    );
    getById.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    const harness = await open('/assistant?note=gone');

    expect(warn).toHaveBeenCalledWith('La nota ya no existe', expect.any(String));
    expect(TestBed.inject(Router).url).toBe('/assistant');
    expect(TestBed.inject(AssistantStore).scope()).toEqual({ kind: 'global' });
    TestBed.tick();
    expect(localStorage.getItem('synap.chat.user-a')).toBeNull();
    expect(harness).toBeTruthy();
  });

  it('a network failure does not discard the note conversation', async () => {
    getById.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    await open('/assistant?note=n9');

    expect(warn).not.toHaveBeenCalled();
    expect(TestBed.inject(AssistantStore).scope()).toEqual({ kind: 'note', noteId: 'n9' });
  });

  it('a bookmark scope explains it is not available and cannot be asked', async () => {
    getById.mockReturnValue(of(note('b1', 'bookmark', 'Un enlace')));
    const harness = await open('/assistant?note=b1');

    expect(text(harness)).toContain('Todavía no puedes preguntar sobre enlaces');
    expect(buttons(harness)).not.toContain('Resume esta nota');
  });

  it('shows the partial-context hint under a partial answer', async () => {
    ask.mockReturnValue(of(answer({ partialContext: true, scope: { noteId: 'n1' } })));
    const harness = await open('/assistant?note=n1');
    const page = harness.routeDebugElement!.componentInstance as { askSuggestion(q: string): void };

    page.askSuggestion('Resume esta nota');
    await settle(harness);

    expect(text(harness)).toContain('La nota es larga: solo se ha usado el principio.');
  });

  it('"#" picks one of the user\'s tags and keeps the rest of the question', async () => {
    const harness = await open('/assistant');
    const input = harness.routeNativeElement!.querySelector('input')!;

    input.value = 'resume #pyt';
    input.dispatchEvent(new Event('input'));
    await settle(harness);
    expect(harness.routeNativeElement!.querySelector('[role=listbox]')?.textContent).toContain('#python');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle(harness);

    expect(TestBed.inject(Router).url).toBe('/assistant?tag=python');
    expect(input.value).toBe('resume');
    expect(ask).not.toHaveBeenCalled();
  });

  it('"@" searches notes and shows bookmarks as unavailable', async () => {
    vi.useFakeTimers();
    try {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/assistant', AssistantPage);
      const input = harness.routeNativeElement!.querySelector('input')!;

      input.value = '@cor';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(250);
      harness.detectChanges();

      expect(search).toHaveBeenCalledWith({ term: 'cor', page: 1, pageSize: 8 });
      const options = [...harness.routeNativeElement!.querySelectorAll('[role=option]')];
      expect(options.map((o) => o.getAttribute('aria-disabled'))).toEqual(['false', 'true']);
      expect(options[1].textContent).toContain('Los enlaces aún no se pueden preguntar');

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await vi.advanceTimersByTimeAsync(50);

      expect(TestBed.inject(Router).url).toBe('/assistant?note=n1');
    } finally {
      vi.useRealTimers();
    }
  });

  describe('actions under an answer', () => {
    async function answerWith(extra: Partial<AssistantAnswer>) {
      ask.mockReturnValue(of(answer(extra)));
      const harness = await open('/assistant');
      const page = harness.routeDebugElement!.componentInstance as { askSuggestion(q: string): void };
      page.askSuggestion('apúntame algo');
      await settle(harness);
      return harness;
    }

    const actionLinks = (harness: RouterTestingHarness) =>
      [...harness.routeNativeElement!.querySelectorAll('.done-actions a')].map((a) => ({
        text: a.textContent?.trim(),
        href: a.getAttribute('href'),
      }));

    it('shows each action as a chip linking to its note or to Memoria', async () => {
      const harness = await answerWith({
        actions: [
          { type: 'noteCreated', noteId: 'n1', title: 'Renovar SSL' },
          { type: 'tagsAdded', noteId: 'n2', title: 'Volúmenes', tags: ['docker'] },
          { type: 'memorySaved', text: 'prefiero respuestas cortas' },
        ],
      });

      expect(actionLinks(harness)).toEqual([
        { text: 'Nota creada: Renovar SSL', href: '/app/notes/n1' },
        { text: 'Etiqueta #docker añadida a Volúmenes', href: '/app/notes/n2' },
        { text: 'Recordado: prefiero respuestas cortas', href: '/app/settings#memoria' },
      ]);
      const icons = [...harness.routeNativeElement!.querySelectorAll('.done-actions .p-chip-icon')].map((i) => i.className);
      expect(icons[0]).toContain('pi-file-plus');
      expect(icons[1]).toContain('pi-tag');
      expect(icons[2]).toContain('pi-lightbulb');
    });

    it('keeps the actions visible when the answer then failed', async () => {
      const harness = await answerWith({
        status: 'rateLimited',
        grounded: false,
        answer: 'Has alcanzado el límite de Groq.',
        actions: [{ type: 'noteCreated', noteId: 'n1', title: 'Renovar SSL' }],
      });

      expect(text(harness)).toContain('Has alcanzado el límite de Groq.');
      expect(actionLinks(harness)).toEqual([{ text: 'Nota creada: Renovar SSL', href: '/app/notes/n1' }]);
    });

    it('shows nothing when there were no actions', async () => {
      const harness = await answerWith({ actions: [] });

      expect(harness.routeNativeElement!.querySelector('.done-actions')).toBeNull();
    });

    it('shows a calendarRead action as a chip without a link', async () => {
      const harness = await answerWith({
        actions: [{ type: 'calendarRead', text: 'Calendario consultado: mañana, jueves 23 de octubre' }],
      });

      // The chip text is visible
      expect(text(harness)).toContain('Calendario consultado: mañana, jueves 23 de octubre');
      // No anchor wrapping the calendar chip
      expect(actionLinks(harness)).toEqual([]);
      // But the chip itself is rendered in done-actions
      expect(harness.routeNativeElement!.querySelector('.done-actions')).not.toBeNull();
    });

    it('enlaza la tarea y el plan, y deja la consulta sin enlace', async () => {
      const harness = await answerWith({
        actions: [
          { type: 'tasksRead', text: 'Tareas consultadas: todas las pendientes' },
          { type: 'taskCreated', taskId: 't1', title: 'Demo' },
          { type: 'dayPlanned', text: 'Plan propuesto: miércoles 23 de diciembre', day: '2026-12-23', areaId: 'a1' },
        ],
      });

      expect(text(harness)).toContain('Tareas consultadas: todas las pendientes');
      expect(actionLinks(harness)).toEqual([
        { text: 'Tarea creada: Demo', href: '/app/tareas/t1' },
        { text: 'Plan propuesto: miércoles 23 de diciembre', href: '/app/hoy/planificar?dia=2026-12-23&ambito=a1' },
      ]);
    });
  });
});
