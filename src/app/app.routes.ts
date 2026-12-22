import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import type { JournalPage } from './features/journal/pages/journal.page';
import type { TaskTemplatesPage } from './features/areas/pages/task-templates.page';

export const routes: Routes = [
  {
    path: 'auth',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: 'app',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./core/layout/app-shell.component').then((m) => m.AppShellComponent),
    children: [
      {
        // El plan del día (specs/planificacion-del-dia); se llega desde «Hoy».
        path: 'hoy/planificar',
        loadComponent: () => import('./features/today/pages/plan.page').then((m) => m.PlanPage),
      },
      {
        // La página de inicio (specs/vista-hoy «Página Hoy como inicio»).
        path: 'hoy',
        loadComponent: () => import('./features/today/pages/today.page').then((m) => m.TodayPage),
      },
      {
        // Las plantillas de tareas (specs/plantillas-tareas); se llega desde «Ámbitos».
        path: 'plantillas',
        canDeactivate: [(page: TaskTemplatesPage) => page.canLeave()],
        loadComponent: () => import('./features/areas/pages/task-templates.page').then((m) => m.TaskTemplatesPage),
      },
      {
        // La bandeja de entrada (specs/bandeja) y la revisión semanal (specs/revision-semanal).
        path: 'bandeja',
        loadComponent: () => import('./features/inbox/pages/inbox.page').then((m) => m.InboxPage),
      },
      {
        path: 'revision',
        loadComponent: () => import('./features/inbox/pages/review.page').then((m) => m.ReviewPage),
      },
      {
        // Los hábitos (specs/habitos).
        path: 'habitos',
        loadComponent: () => import('./features/habits/pages/habits.page').then((m) => m.HabitsPage),
      },
      {
        // El diario (specs/diario); el día va en `?dia=` y cambiarlo también pasa por la guarda.
        path: 'diario',
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canDeactivate: [(page: JournalPage) => page.canLeave()],
        loadComponent: () => import('./features/journal/pages/journal.page').then((m) => m.JournalPage),
      },
      {
        path: 'notes',
        loadChildren: () => import('./features/notes/notes.routes').then((m) => m.NOTES_ROUTES),
      },
      {
        path: 'assistant',
        loadChildren: () =>
          import('./features/assistant/assistant.routes').then((m) => m.ASSISTANT_ROUTES),
      },
      {
        path: 'reminders',
        loadComponent: () =>
          import('./features/reminders/pages/reminders.page').then((m) => m.RemindersPage),
      },
      {
        path: 'calendar',
        loadComponent: () =>
          import('./features/calendar/pages/calendar.page').then((m) => m.CalendarPage),
      },
      {
        path: 'ambitos',
        loadChildren: () => import('./features/areas/areas.routes').then((m) => m.AREAS_ROUTES),
      },
      {
        // También el destino del enlace de los recordatorios de Telegram (ReminderMessage).
        path: 'tareas/:id',
        loadComponent: () =>
          import('./features/areas/pages/task-detail.page').then((m) => m.TaskDetailPage),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/settings/pages/settings.page').then((m) => m.SettingsPage),
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'hoy',
      },
    ],
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'app',
  },
  {
    path: '**',
    loadComponent: () => import('./features/not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
