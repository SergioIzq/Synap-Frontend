import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';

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
        // La página de inicio (specs/vista-hoy «Página Hoy como inicio»).
        path: 'hoy',
        loadComponent: () => import('./features/today/pages/today.page').then((m) => m.TodayPage),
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
