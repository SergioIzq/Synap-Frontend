import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DurationPickerComponent } from './duration-picker.component';

/** planificar-mi-dia 2.2: el selector de duración estimada. */
describe('DurationPickerComponent', () => {
  let fixture: ComponentFixture<DurationPickerComponent>;

  async function render(value: number | null): Promise<string> {
    fixture = TestBed.createComponent(DurationPickerComponent);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent!.trim();
  }

  it('sin duración dice «Sin estimar»', async () => {
    expect(await render(null)).toContain('Sin estimar');
  });

  it('muestra también una duración que no está entre las habituales', async () => {
    expect(await render(75)).toContain('1 h 15 min');
    expect(fixture.componentInstance['options']().map((o) => o.value)).toContain(75);
  });
});
