import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ConfirmationService } from 'primeng/api';
import { of } from 'rxjs';
import { InboxListComponent } from './inbox-list.component';
import { InboxStore } from '../store/inbox.store';
import { InboxService } from '../../../core/services/api/inbox.service';
import { NoteService } from '../../../core/services/api/note.service';
import { TaskService } from '../../../core/services/api/task.service';
import { AreasStore } from '../../areas/store/areas.store';
import { InboxEntry } from '../../../core/models';

const note: InboxEntry = {
  kind: 'note',
  id: 'n1',
  noteType: 'text',
  title: 'Comprar pilas',
  excerpt: null,
  areaPath: null,
  origin: 'telegram',
  capturedAt: '2026-12-18T10:00:00',
};

/** bandeja-y-revision-semanal 2.3 - specs/bandeja «[FRONT] Página Bandeja». */
describe('InboxListComponent', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = { count: vi.fn(() => of(0)), processed: vi.fn(() => of(undefined)) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: InboxService, useValue: service },
        { provide: NoteService, useValue: {} },
        { provide: TaskService, useValue: {} },
        { provide: AreasStore, useValue: { ensureLoaded: vi.fn(async () => undefined), options: () => [] } },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(InboxListComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('sin entradas enseña el estado vacío', () => {
    TestBed.inject(InboxStore).show({ items: [], total: 0 });
    const { el } = render();

    expect(el.textContent).toContain('No hay nada pendiente en la bandeja.');
  });

  it('enseña la entrada y «procesada» la saca de la lista', async () => {
    TestBed.inject(InboxStore).show({ items: [note], total: 1 });
    const { fixture, el } = render();

    expect(el.textContent).toContain('Comprar pilas');
    expect(el.textContent).toContain('Desde Telegram');

    el.querySelector<HTMLButtonElement>('button[aria-label="Marcar como procesada"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service['processed']).toHaveBeenCalledWith('note', 'n1');
    expect(el.textContent).toContain('No hay nada pendiente en la bandeja.');
  });
});
