import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import {
  AREA_COLORS,
  AREA_ICONS,
  AreaDetail,
  MAX_AREA_KIND,
  MAX_AREA_NAME,
  MAX_LEVELS,
  MAX_LEVEL_NAME,
  areaIconClass,
} from '../../../core/models';
import { AreasStore } from '../store/areas.store';

/** Crear un ámbito, crear un hijo o editar un elemento existente. */
export type AreaDialogRequest =
  | { mode: 'create'; parentId: string | null; suggestedKind?: string | null }
  | { mode: 'edit'; area: AreaDetail };

/**
 * Diálogo de crear y editar elementos (specs/ambitos). Un ámbito, además, define sus niveles; al
 * crear un hijo se propone como tipo el nombre de nivel de su profundidad, que el usuario puede
 * cambiar o vaciar. Color e icono se eligen de los conjuntos cerrados.
 */
@Component({
  selector: 'app-area-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, DialogModule, InputTextModule],
  styles: [`
    form { display: flex; flex-direction: column; gap: 0.9rem; }
    label { display: block; margin-bottom: 0.3rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-text-muted-color); }
    input[pInputText] { width: 100%; }
    .hint { margin: 0.25rem 0 0; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .swatches, .icons { display: flex; flex-wrap: wrap; gap: 0.35rem; }

    .swatch, .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1.9rem;
      height: 1.9rem;
      border: 2px solid transparent;
      border-radius: 50%;
      background: none;
      cursor: pointer;
      padding: 0;
      color: var(--p-text-color);
    }

    .swatch span { width: 1.25rem; height: 1.25rem; border-radius: 50%; display: block; }
    .swatch.none span { border: 1px dashed var(--p-text-muted-color); }
    .swatch.active, .icon-btn.active { border-color: var(--p-primary-color); }

    .icon-btn { border-radius: 8px; }
    .icon-btn:hover, .swatch:hover { background: var(--p-content-hover-background); }

    .levels { display: flex; flex-direction: column; gap: 0.4rem; }
    .level { display: flex; align-items: center; gap: 0.4rem; }
    .level .n { width: 1.4rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); text-align: right; flex-shrink: 0; }

    .error { margin: 0; font-size: var(--synap-text-xs); color: var(--synap-overdue); }
    .buttons { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `],
  template: `
    <p-dialog
      [header]="header()"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [dismissableMask]="true"
      [style]="{ width: 'min(480px, calc(100vw - 2rem))' }"
      [draggable]="false"
    >
      <form (submit)="$event.preventDefault(); save()">
        <div>
          <label for="area-name">Nombre</label>
          <input
            id="area-name"
            pInputText
            [value]="name()"
            (input)="name.set($any($event.target).value)"
            [attr.maxlength]="maxName"
            [placeholder]="isRoot() ? 'Ej.: Montrel, Universidad, Casa' : 'Ej.: ACME, Cálculo'"
            autocomplete="off"
          />
        </div>

        <div>
          <label for="area-kind">Tipo (opcional)</label>
            <input
              id="area-kind"
              pInputText
              [value]="kind()"
              (input)="kind.set($any($event.target).value)"
              [attr.maxlength]="maxKind"
              placeholder="Ej.: Cliente, Proyecto, Asignatura"
              autocomplete="off"
            />
            @if (suggestedKind()) {
              <p class="hint">Sugerido por los niveles del ámbito: {{ suggestedKind() }}</p>
            }
        </div>

        <div>
          <label>Color</label>
          <div class="swatches" role="radiogroup" aria-label="Color">
            <button type="button" class="swatch none" [class.active]="!color()" (click)="color.set(null)" [attr.aria-checked]="!color()" role="radio" [attr.aria-label]="isRoot() ? 'Sin color' : 'Heredar el color'" [title]="isRoot() ? 'Sin color' : 'Heredar el color'"><span></span></button>
            @for (c of colors; track c.key) {
              <button type="button" class="swatch" [class.active]="color() === c.key" (click)="color.set(c.key)" role="radio" [attr.aria-checked]="color() === c.key" [attr.aria-label]="c.label" [title]="c.label">
                <span [style.background]="'light-dark(' + c.light + ', ' + c.dark + ')'"></span>
              </button>
            }
          </div>
        </div>

        <div>
          <label>Icono</label>
          <div class="icons" role="radiogroup" aria-label="Icono">
            @for (icon of icons; track icon) {
              <button type="button" class="icon-btn" [class.active]="(iconValue() ?? 'folder') === icon" (click)="iconValue.set(icon)" role="radio" [attr.aria-checked]="(iconValue() ?? 'folder') === icon" [attr.aria-label]="icon">
                <i [class]="iconClass(icon)"></i>
              </button>
            }
          </div>
        </div>

        @if (isRoot()) {
          <div>
            <label>Niveles (opcional)</label>
            <p class="hint" style="margin: 0 0 0.4rem">
              Cómo se llaman los elementos de cada profundidad, p. ej. «Cliente» y luego «Proyecto». Es solo una sugerencia.
            </p>
            <div class="levels">
              @for (level of levels(); track $index; let i = $index) {
                <div class="level">
                  <span class="n">{{ i + 1 }}</span>
                  <input pInputText [value]="level" (input)="setLevel(i, $any($event.target).value)" [attr.maxlength]="maxLevelName" [attr.aria-label]="'Nivel ' + (i + 1)" autocomplete="off" />
                  <p-button icon="pi pi-times" size="small" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Quitar nivel" (onClick)="removeLevel(i)" />
                </div>
              }
            </div>
            @if (levels().length < maxLevels) {
              <p-button label="Añadir nivel" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="addLevel()" />
            }
          </div>
        }

        @if (validationError()) {
          <p class="error">{{ validationError() }}</p>
        }

        <div class="buttons">
          <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" [label]="request()?.mode === 'edit' ? 'Guardar' : 'Crear'" icon="pi pi-check" [loading]="store.saving()" [disabled]="!!validationError() || !name().trim()" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class AreaDialogComponent {
  protected readonly store = inject(AreasStore);

  /** El id creado, o el editado. */
  readonly saved = output<string>();

  protected readonly maxName = MAX_AREA_NAME;
  protected readonly maxKind = MAX_AREA_KIND;
  protected readonly maxLevels = MAX_LEVELS;
  protected readonly maxLevelName = MAX_LEVEL_NAME;
  protected readonly colors = Object.entries(AREA_COLORS).map(([key, value]) => ({ key, ...value }));
  protected readonly icons = AREA_ICONS;

  protected readonly visible = signal(false);
  protected readonly request = signal<AreaDialogRequest | null>(null);
  protected readonly name = signal('');
  protected readonly kind = signal('');
  protected readonly color = signal<string | null>(null);
  protected readonly iconValue = signal<string | null>(null);
  protected readonly levels = signal<string[]>([]);

  protected readonly isRoot = computed(() => {
    const request = this.request();
    if (!request) return false;
    return request.mode === 'create' ? request.parentId === null : request.area.parentId === null;
  });

  protected readonly suggestedKind = computed(() => {
    const request = this.request();
    return request?.mode === 'create' ? (request.suggestedKind ?? null) : null;
  });

  protected readonly header = computed(() => {
    const request = this.request();
    if (!request) return '';
    if (request.mode === 'edit') return this.isRoot() ? 'Editar ámbito' : 'Editar elemento';
    if (request.parentId === null) return 'Nuevo ámbito';
    return request.suggestedKind ? `Nuevo ${request.suggestedKind.toLowerCase()}` : 'Nuevo elemento';
  });

  protected readonly validationError = computed(() => {
    if (this.levels().some((level) => !level.trim())) return 'Los niveles no pueden quedar vacíos: quita los que sobren.';
    return null;
  });

  open(request: AreaDialogRequest): void {
    this.request.set(request);
    if (request.mode === 'edit') {
      const area = request.area;
      this.name.set(area.name);
      this.kind.set(area.kind ?? '');
      this.color.set(area.color);
      this.iconValue.set(area.icon);
      this.levels.set([...(area.levelNames ?? [])]);
    } else {
      this.name.set('');
      this.kind.set(request.suggestedKind ?? '');
      this.color.set(null);
      this.iconValue.set(null);
      this.levels.set([]);
    }
    this.visible.set(true);
  }

  protected iconClass(icon: string): string {
    return areaIconClass(icon);
  }

  protected addLevel(): void {
    this.levels.update((levels) => [...levels, '']);
  }

  protected removeLevel(index: number): void {
    this.levels.update((levels) => levels.filter((_, i) => i !== index));
  }

  protected setLevel(index: number, value: string): void {
    this.levels.update((levels) => levels.map((level, i) => (i === index ? value : level)));
  }

  protected async save(): Promise<void> {
    const request = this.request();
    if (!request || !this.name().trim() || this.validationError()) return;

    const input = {
      name: this.name().trim(),
      kind: this.kind().trim() || null,
      color: this.color(),
      icon: this.iconValue(),
      levelNames: this.isRoot() ? this.levels().map((level) => level.trim()) : null,
    };

    try {
      if (request.mode === 'edit') {
        await this.store.update(request.area.id, input);
        this.saved.emit(request.area.id);
      } else {
        this.saved.emit(await this.store.create({ ...input, parentId: request.parentId }));
      }
      this.visible.set(false);
    } catch {
      // El store ya avisó con el mensaje del servidor; el diálogo sigue abierto con lo escrito.
    }
  }
}
