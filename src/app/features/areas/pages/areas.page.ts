import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { FormsModule } from '@angular/forms';
import { ArchivedArea, areaTone, areaIconClass, crumbsLabel } from '../../../core/models';
import { AreaService } from '../../../core/services/api/area.service';
import { formatDateTime } from '../../../core/utils/dates';
import { AreaTreeComponent } from '../components/area-tree.component';
import { AreasStore } from '../store/areas.store';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';

type Tab = 'active' | 'archived';

/**
 * «Ámbitos» sin elemento seleccionado (specs/ambitos «Árbol de ámbitos»): en móvil, el árbol entero;
 * en escritorio el árbol ya está en la columna del layout, así que aquí se invita a elegir uno. Y la
 * vista de archivados desde la que se restauran.
 */
@Component({
  selector: 'app-areas-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, AreaTreeComponent, ButtonModule, FormsModule, MessageModule, RouterLink, SelectButtonModule],
  styles: [`
    /* Sus partes se colocan en la rejilla de areas-layout: cabecera arriba y panel junto al árbol. */
    :host { display: contents; }
    .top { grid-area: 1 / 1 / 2 / 3; }
    .panel { grid-area: 2 / 2; min-width: 0; }

    app-page-header { margin-bottom: 1.5rem; }

    .templates {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.35rem 0;
      font-size: var(--synap-text-sm);
      color: var(--p-primary-color);
      text-decoration: none;
      &:hover { text-decoration: underline; }
    }

    .panel {
      padding: 0.5rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
    }

    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }

    li {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.6rem 0.5rem;
      border-radius: var(--synap-radius-control);

      i { flex-shrink: 0; }
      .body { flex: 1; min-width: 0; }
      a { color: var(--p-text-color); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
      a:hover { text-decoration: underline; }
      small { display: block; margin-top: 0.1rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); overflow-wrap: anywhere; }
    }

    .empty { margin: 0.75rem; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }

    .pick {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      padding: 2.5rem 1.5rem;
      text-align: center;
      color: var(--p-text-muted-color);
      i { font-size: var(--synap-text-xl); }
      p { margin: 0; font-size: var(--synap-text-sm); max-width: 26rem; }
    }

    .mobile-only { display: none; }
    @media (max-width: 767px) {
      .mobile-only { display: block; }
      .desktop-only { display: none; }
    }
  `],
  template: `
    <div class="top">
    <app-page-header heading="Ámbitos">
      <p-selectbutton
        [options]="tabs"
        optionLabel="label"
        optionValue="value"
        [allowEmpty]="false"
        size="small"
        [ngModel]="tab()"
        (ngModelChange)="setTab($event)"
        aria-label="Vista"
      />
      <a class="templates" routerLink="/app/plantillas"><i class="pi pi-clone" aria-hidden="true"></i> Plantillas</a>
    </app-page-header>

    @if (store.error(); as error) {
      <p-message severity="error" size="small">{{ error }}</p-message>
    }
    </div>

    @if (tab() === 'active') {
      <div class="panel mobile-only">
        <app-area-tree class="touch" />
      </div>
      <div class="panel pick desktop-only">
        <i class="pi pi-sitemap"></i>
        <p>Elige un elemento en el árbol para ver sus hijos, tareas y notas, o crea un ámbito con «+».</p>
      </div>
    } @else {
      <div class="panel">
        @if (archived().length === 0) {
          <p class="empty">{{ loadingArchived() ? 'Cargando…' : 'No tienes nada archivado.' }}</p>
        } @else {
          <ul>
            @for (area of archived(); track area.id) {
              <li>
                <i [class]="icon(area)" [style.color]="color(area)"></i>
                <div class="body">
                  <a [routerLink]="['/app/ambitos', area.id]">{{ area.name }}</a>
                  <small>{{ path(area) }}, archivado {{ date(area.archivedAt) }}</small>
                </div>
                <p-button label="Restaurar" icon="pi pi-undo" size="small" severity="secondary" [outlined]="true" [loading]="restoring() === area.id" (onClick)="restore(area)" />
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class AreasPage {
  protected readonly store = inject(AreasStore);
  private readonly service = inject(AreaService);

  protected readonly tabs: { label: string; value: Tab }[] = [
    { label: 'Activos', value: 'active' },
    { label: 'Archivados', value: 'archived' },
  ];

  protected readonly tab = signal<Tab>('active');
  protected readonly archived = signal<ArchivedArea[]>([]);
  protected readonly loadingArchived = signal(false);
  protected readonly restoring = signal<string | null>(null);

  constructor() {
    // Siempre fresco al entrar: los contadores pueden haber cambiado en otra página.
    void this.store.load();
  }

  protected async setTab(tab: Tab): Promise<void> {
    this.tab.set(tab);
    if (tab === 'archived') await this.loadArchived();
  }

  private async loadArchived(): Promise<void> {
    this.loadingArchived.set(true);
    try {
      this.archived.set(await firstValueFrom(this.service.archived()));
    } catch {
      this.archived.set([]);
    } finally {
      this.loadingArchived.set(false);
    }
  }

  protected async restore(area: ArchivedArea): Promise<void> {
    this.restoring.set(area.id);
    try {
      await this.store.restore(area.id);
      await this.loadArchived();
    } catch {
      // El store ya mostró el error.
    } finally {
      this.restoring.set(null);
    }
  }

  protected icon(area: ArchivedArea): string {
    return areaIconClass(area.icon);
  }

  protected color(area: ArchivedArea): string | null {
    return areaTone(area.color ?? [...area.path].reverse().find((crumb) => crumb.color)?.color);
  }

  /** La ruta hasta el padre; el propio nombre ya va en el enlace. */
  protected path(area: ArchivedArea): string {
    const parents = area.path.slice(0, -1);
    return parents.length ? crumbsLabel(parents) : 'Ámbito';
  }

  protected date(value: string): string {
    return formatDateTime(value);
  }
}
