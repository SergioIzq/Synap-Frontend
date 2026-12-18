import { ChangeDetectionStrategy, Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { Habit, areaHex, areaIconClass, habitFrequencyLabel } from '../../../core/models';
import { onPullToRefresh } from '../../../core/services/pull-to-refresh.service';
import { HabitDialogComponent } from '../components/habit-dialog.component';
import { HabitGridComponent } from '../components/habit-grid.component';
import { HabitsStore } from '../store/habits.store';

/**
 * La página «Hábitos» (specs/habitos «[FRONT] Página Hábitos»): cada hábito con sus rachas, su
 * porcentaje y la cuadrícula de las últimas semanas; alta, edición, archivo y borrado.
 */
@Component({
  selector: 'app-habits-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, HabitDialogComponent, HabitGridComponent, MessageModule, SkeletonModule],
  styles: [`
    .page { padding: 1rem; display: flex; flex-direction: column; gap: 1rem; max-width: 60rem; }
    .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
    h2 { margin: 0; font-size: 1.35rem; }
    .intro { margin: 0.15rem 0 0; font-size: 0.9rem; color: var(--p-text-muted-color); }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr)); gap: 0.75rem; }
    .card {
      display: flex; flex-direction: column; gap: 0.6rem; padding: 0.9rem;
      border: 1px solid var(--p-content-border-color); border-radius: var(--p-border-radius, 6px);
      background: var(--p-content-background);
    }
    .head { display: flex; align-items: center; gap: 0.6rem; }
    .head i.icon { font-size: 1.1rem; }
    .name { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
    .freq { font-size: 0.78rem; color: var(--p-text-muted-color); }
    .stats { display: flex; gap: 1rem; font-size: 0.8rem; color: var(--p-text-muted-color); }
    .stats strong { display: block; font-size: 1.1rem; color: var(--p-text-color); }
    .actions { display: flex; }
    .empty { padding: 2rem 1rem; text-align: center; color: var(--p-text-muted-color); border: 1px dashed var(--p-content-border-color); border-radius: var(--p-border-radius, 6px); }
    .empty i { font-size: 1.6rem; display: block; margin-bottom: 0.5rem; }
    .empty p { margin: 0 0 0.75rem; }
    h3 { margin: 0.5rem 0 0; font-size: 1rem; }
    .archived { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
    .archived li { display: flex; align-items: center; gap: 0.5rem; }
    .archived .name { font-weight: 400; }
  `],
  template: `
    <div class="page">
      <div class="top">
        <div>
          <h2>Hábitos</h2>
          <p class="intro">Marca cada día lo que cumples. Puedes corregir hoy y los 7 días anteriores.</p>
        </div>
        <p-button label="Nuevo hábito" icon="pi pi-plus" size="small" (onClick)="dialog().open()" />
      </div>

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
              <article class="card" [attr.aria-label]="habit.name">
                <div class="head">
                  <i [class]="icon(habit)" [style.color]="color(habit)" aria-hidden="true"></i>
                  <div class="name">
                    {{ habit.name }}
                    <div class="freq">{{ frequency(habit) }}</div>
                  </div>
                  <div class="actions">
                    <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [rounded]="true"
                      ariaLabel="Editar" title="Editar" (onClick)="dialog().open(habit)" />
                    <p-button icon="pi pi-inbox" size="small" severity="secondary" [text]="true" [rounded]="true"
                      ariaLabel="Archivar" title="Archivar" [disabled]="store.busy().has(habit.id)" (onClick)="store.archive(habit)" />
                    <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [rounded]="true"
                      ariaLabel="Borrar" title="Borrar" [disabled]="store.busy().has(habit.id)" (onClick)="confirmRemove(habit)" />
                  </div>
                </div>
                <div class="stats">
                  <span><strong>{{ habit.currentStreak }}</strong>racha</span>
                  <span><strong>{{ habit.bestStreak }}</strong>mejor racha</span>
                  <span><strong>{{ habit.completionRate === null ? '—' : habit.completionRate + '%' }}</strong>últimos 30 días</span>
                </div>
                <app-habit-grid [habit]="habit" [today]="store.today()!" />
              </article>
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
    return areaHex(habit.color);
  }

  protected frequency(habit: Habit): string {
    return habitFrequencyLabel(habit);
  }
}
