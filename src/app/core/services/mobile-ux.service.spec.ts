import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { MobileUxService } from './mobile-ux.service';

/** diario 2.5 - el aviso de una guarda no puede deshacer la navegación que confirma. */
describe('MobileUxService: hojas e historial', () => {
  let leave: (value: boolean) => void;
  let stop: () => void;
  const frame = () => new Promise((resolve) => setTimeout(resolve, 60));
  const openSheet = () => {
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.className = 'synap-sheet';
    sheet.getClientRects = () => [{}] as unknown as DOMRectList;
    return sheet;
  };

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    TestBed.configureTestingModule({
      providers: [
        MessageService,
        provideRouter([
          { path: 'a', children: [], canDeactivate: [() => new Promise<boolean>((resolve) => (leave = resolve))] },
          { path: 'b', children: [] },
        ]),
      ],
    });
    TestBed.inject(MobileUxService).start({ onDestroy: (fn: () => void) => (stop = fn) } as unknown as DestroyRef);
  });

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('una hoja normal lleva entrada y se retira al cerrarla', async () => {
    const push = vi.spyOn(history, 'pushState');
    const go = vi.spyOn(history, 'go').mockImplementation(() => undefined);
    const sheet = openSheet();
    await frame();
    expect(push).toHaveBeenCalledOnce();
    sheet.remove();
    await frame();
    expect(go).toHaveBeenCalledWith(-1);
  });

  it('la que se abre durante una navegación no toca el historial', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/a');
    const push = vi.spyOn(history, 'pushState');
    const go = vi.spyOn(history, 'go').mockImplementation(() => undefined);

    const navigation = router.navigateByUrl('/b');
    await frame();
    const sheet = openSheet();
    await frame();
    expect(push).not.toHaveBeenCalled();
    leave(true);
    await navigation;
    sheet.remove();
    await frame();

    expect(router.url).toBe('/b');
    expect(go).not.toHaveBeenCalled();
  });
});
