import { ChangeDetectionStrategy, Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { Habit, areaTone, areaIconClass } from '../../../core/models';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { HabitDialogComponent } from '../components/habit-dialog.component';
import { HabitCardComponent } from '../components/habit-card.component';
import { HabitsStore } from '../store/habits.store';
import { PageHeaderComponent } from '../../../shared/components/page-header.component';

/**
 * La página «Hábitos» (specs/habitos «[FRONT] Página Hábitos»): una tarjeta por hábito activo, los
 * archivados aparte, y alta, edición, archivo y borrado.
 */
@Component({
  selector: 'app-habits-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, ButtonModule, HabitCardComponent, HabitDialogComponent, MessageModule, SkeletonModule],
  styles: [`
    .page { display: flex; flex-direction: column; gap: 1rem; }
    .intro { margin: 0.15rem 0 0; font-size: var(--synap-text-sm); color: var(--p-text-muted-color); }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr)); gap: 0.75rem; align-items: start; }
    .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .empty { padding: 2rem 1rem; text-align: center; color: var(--p-text-muted-color); border: 1px dashed var(--p-content-border-color); border-radius: var(--synap-radius-control); }
    .empty i { font-size: var(--synap-text-xl); display: block; margin-bottom: 0.5rem; }
    .empty p { margin: 0 0 0.75rem; }
    .archived { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
    .archived li { display: flex; align-items: center; gap: 0.5rem; }
  `],
  template: `
    <div class="page">
      <app-page-header heading="Hábitos" intro="Marca cada día lo que cumples. Puedes corregir hoy y los 7 días anteriores.">
        <p-button label="Nuevo hábito" icon="pi pi-plus" (onClick)="dialog().open()" />
      </app-page-header>

      @if (store.error(); as error) {
        <p-message severity="error" styleClass="w-full"><span>{{ error }}</span></p-message>
      }

      @if (!store.loaded() && store.loading()) {
        <p-skeleton height="8rem" />
      } @else if (store.loaded()) {
        @if (store.habits().length === 0) {
          <div class="empty">
            <i class="pi pi-check-circle"></i>
            <p>Todavía no sigues ningún hábito.</p>
            <p-button label="Crear el primero" icon="pi pi-plus" size="small" (onClick)="dialog().open()" />
          </div>
        } @else {
          <div class="list">
            @for (habit of store.habits(); track habit.id) {
              <app-habit-card [habit]="habit" [today]="store.today()!" (edit)="dialog().open(habit)" (remove)="confirmRemove(habit)" />
            }
          </div>
        }

        <div>
          <p-button [label]="showArchived() ? 'Ocultar archivados' : 'Ver archivados'" size="small" [text]="true"
            [icon]="showArchived() ? 'pi pi-chevron-up' : 'pi pi-chevron-down'" (onClick)="toggleArchived()" />
          @if (showArchived()) {
            @if (store.archived().length === 0) {
              <p class="intro">No tienes hábitos archivados.</p>
            } @else {
              <ul class="archived">
                @for (habit of store.archived(); track habit.id) {
                  <li>
                    <i [class]="icon(habit)" [style.color]="color(habit)" aria-hidden="true"></i>
                    <span class="name">{{ habit.name }}</span>
                    <p-button label="Restaurar" size="small" severity="secondary" [text]="true"
                      [disabled]="store.busy().has(habit.id)" (onClick)="store.restore(habit)" />
                    <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [rounded]="true"
                      ariaLabel="Borrar" title="Borrar" [disabled]="store.busy().has(habit.id)" (onClick)="confirmRemove(habit)" />
                  </li>
                }
              </ul>
            }
          }
        </div>
      }
    </div>

    <app-habit-dialog />
  `,
})
export class HabitsPage implements OnInit {
  protected readonly store = inject(HabitsStore);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly dialog = viewChild.required(HabitDialogComponent);
  protected readonly showArchived = signal(false);

  constructor() {
    onPullToRefresh(() => this.store.load());
  }

  async ngOnInit(): Promise<void> {
    // Se pide al entrar: lo de otra sesión en este dispositivo no vale.
    this.store.reset();
    await this.store.load();
  }

  protected async toggleArchived(): Promise<void> {
    this.showArchived.update((v) => !v);
    if (this.showArchived()) await this.store.loadArchived();
  }

  protected confirmRemove(habit: Habit): void {
    this.confirmation.confirm({
      header: 'Borrar hábito',
      message: `«${habit.name}» y todos sus días marcados se borrarán definitivamente. Si solo quieres dejar de verlo, archívalo. ¿Continuar?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Borrar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.store.remove(habit),
    });
  }

  protected icon(habit: Habit): string {
    return habit.icon ? areaIconClass(habit.icon) : 'pi pi-check-circle';
  }

  protected color(habit: Habit): string | null {
    return areaTone(habit.color);
  }
}
