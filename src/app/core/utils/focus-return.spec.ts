import { FocusReturn } from './focus-return';

/** sesiones-pomodoro 2.10. */
describe('FocusReturn', () => {
  const button = () => document.body.appendChild(document.createElement('button'));
  afterEach(() => document.body.replaceChildren());

  it('devuelve el foco a quien abrió', () => {
    const opener = button();
    const focus = new FocusReturn();
    opener.focus();
    focus.remember();
    opener.blur();
    focus.restore();
    expect(document.activeElement).toBe(opener);
  });

  it('también si el diálogo que se cierra aún lo tiene dentro', () => {
    const opener = button();
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    const inside = dialog.appendChild(document.createElement('button'));
    const focus = new FocusReturn();
    opener.focus();
    focus.remember();
    inside.focus();
    focus.restore();
    expect(document.activeElement).toBe(opener);
  });

  it('no lo quita de donde ya se haya puesto', () => {
    const [opener, other] = [button(), button()];
    const focus = new FocusReturn();
    opener.focus();
    focus.remember();
    other.focus();
    focus.restore();
    expect(document.activeElement).toBe(other);
  });
});
