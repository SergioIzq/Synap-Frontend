import { haptic } from './haptic';

describe('haptic', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('no falla si el navegador no puede vibrar', () => {
    expect(() => haptic('error')).not.toThrow();
  });

  it('vibra en pantallas táctiles', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });

    haptic('success');

    expect(vibrate).toHaveBeenCalledWith(12);
    delete (navigator as { vibrate?: unknown }).vibrate;
  });
});
