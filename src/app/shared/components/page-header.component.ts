import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * La cabecera de todas las secciones (specs/web-experience «Cabecera de página común»): el título,
 * un texto de apoyo y, como contenido, las acciones. El texto con enlaces va con el atributo `intro`.
 */
@Component({
  selector: 'app-page-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem 1.25rem; margin-bottom: 0.75rem; }
    .text { min-width: 0; }
    h1 { margin: 0; font-size: var(--synap-text-title); font-weight: 800; letter-spacing: -0.045em; line-height: 1.05; overflow-wrap: anywhere; }
    .intro { margin-top: 0.5rem; max-width: 70ch; font-size: var(--synap-text-md); line-height: 1.5; color: var(--p-text-muted-color); }
    .intro:empty { display: none; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-width: 0; max-width: 100%; }
    .actions:empty { display: none; }
  `],
  template: `
    <div class="text">
      <h1>{{ heading() }}</h1>
      <div class="intro">{{ intro() }}<ng-content select="[intro]" /></div>
    </div>
    <div class="actions"><ng-content /></div>
  `,
})
export class PageHeaderComponent {
  readonly heading = input.required<string>();
  readonly intro = input('');
}
