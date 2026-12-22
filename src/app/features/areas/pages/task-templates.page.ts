import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TaskTemplate, taskCount } from '../../../core/models';
import { NotificationService } from '../../../core/services/notification.service';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { TemplateEditorComponent } from '../components/template-editor.component';
import { TaskTemplatesStore } from '../store/task-templates.store';

/** La página «Plantillas» (specs/plantillas-tareas «[FRONT] Página Plantillas»). */
@Component({
  selector: 'app-task-templates-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TaskTemplatesStore],
  imports: [ButtonModule, MessageModule, RouterLink, SkeletonModule, TemplateEditorComponent],
  styles: [`
    .page { padding: 1rem; display: flex; flex-direction: column; gap: 1rem; max-width: 48rem; }
    .back { font-size: 0.8rem; color: var(--p-text-muted-color); text-decoration: none; }
    .back:hover { text-decoration: underline; }
    .top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 0.75rem 1rem; }
    .top > div { flex: 1 1 14rem; min-width: 0; }
    h2 { margin: 0; font-size: 1.35rem; }
    .intro { margin: 0.15rem 0 0; font-size: 0.9rem; color: var(--p-text-muted-color); }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    li {
      display: flex; align-items: center; gap: 0.6rem; padding: 0.7rem 0.9rem;
      border: 1px solid var(--p-content-border-color); border-radius: var(--p-border-radius, 6px);
      background: var(--p-content-background);
    }
    .body { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
    .body small { display: block; font-weight: 400; font-size: 0.78rem; color: var(--p-text-muted-color); }
    .actions { display: flex; flex-shrink: 0; }
    .empty { padding: 2rem 1rem; text-align: center; color: var(--p-text-muted-color); border: 1px dashed var(--p-content-border-color); border-radius: var(--p-border-radius, 6px); }
    .empty i { font-size: 1.6rem; display: block; margin-bottom: 0.5rem; }
    .empty p { margin: 0 0 0.75rem; }
  `],
  template: `
    <div class="page">
      <a class="back" routerLink="/app/ambitos"><i class="pi pi-arrow-left" style="font-size: 0.7rem"></i> Ámbitos</a>
      <div class="top">
        <div>
          <h2>Plantillas</h2>
          <p class="intro">Conjuntos de tareas para crearlas de una vez en un elemento.</p>
        </div>
        <p-button label="Nueva plantilla" icon="pi pi-plus" size="small" (onClick)="editor().open()" />
      </div>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (store.loaded()) {
        @if (store.templates().length === 0) {
          <div class="empty">
            <i class="pi pi-clone"></i>
            <p>Guarda las tareas que repites, como preparar un viaje o empezar una asignatura, con sus pasos y sus plazos. Después las creas todas a partir de una fecha.</p>
            <p-button label="Crear la primera" icon="pi pi-plus" size="small" (onClick)="editor().open()" />
          </div>
        } @else {
          <ul>
            @for (template of store.templates(); track template.id) {
              <li>
                <div class="body">{{ template.name }}<small>{{ count(template) }}</small></div>
                <div class="actions">
                  <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [rounded]="true"
                    [ariaLabel]="'Editar ' + template.name" title="Editar" (onClick)="editor().open(template)" />
                  <p-button icon="pi pi-clone" size="small" severity="secondary" [text]="true" [rounded]="true"
                    [ariaLabel]="'Duplicar ' + template.name" title="Duplicar" (onClick)="editor().open(template, true)" />
                  <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [rounded]="true"
                    [ariaLabel]="'Borrar ' + template.name" title="Borrar" [disabled]="removing() === template.id" (onClick)="confirmRemove(template)" />
                </div>
              </li>
            }
          </ul>
        }
      } @else if (!store.error()) {
        <p-skeleton height="8rem" />
      }
    </div>

    <app-template-editor />
  `,
})
export class TaskTemplatesPage {
  protected readonly store = inject(TaskTemplatesStore);
  private readonly confirmation = inject(ConfirmationService);
  private readonly notifications = inject(NotificationService);
  protected readonly editor = viewChild.required(TemplateEditorComponent);
  protected readonly removing = signal<string | null>(null);

  constructor() {
    onPullToRefresh(() => this.store.load());
    void this.store.load();
  }

  /** Lo usa la ruta (`canDeactivate`): no se sale con una plantilla a medio escribir sin preguntar. */
  canLeave(): boolean | Promise<boolean> {
    return this.editor().canClose();
  }

  protected count(template: TaskTemplate): string {
    return taskCount(template.tasks.length);
  }

  protected confirmRemove(template: TaskTemplate): void {
    this.confirmation.confirm({
      header: 'Borrar plantilla',
      message: `«${template.name}» se borrará definitivamente. Las tareas que creaste con ella se conservan. ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Borrar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: async () => {
        this.removing.set(template.id);
        if (await this.store.remove(template.id)) this.notifications.success('Plantilla borrada');
        this.removing.set(null);
      },
    });
  }
}
