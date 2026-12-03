import { Routes } from '@angular/router';

/** «/app/ambitos» y «/app/ambitos/:id» (ambitos-y-tareas design.md D7). */
export const AREAS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/areas.page').then((m) => m.AreasPage),
  },
  {
    path: ':id',
    loadComponent: () => import('./pages/area.page').then((m) => m.AreaPage),
  },
];
