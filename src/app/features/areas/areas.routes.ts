import { Routes } from '@angular/router';

/**
 * «/app/ambitos» y «/app/ambitos/:id» dentro del maestro-detalle de la sección (ambitos-y-tareas
 * design.md D7): el layout pone el árbol y el hijo, el estado vacío o la página de elemento.
 */
export const AREAS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/areas-layout.page').then((m) => m.AreasLayoutPage),
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/areas.page').then((m) => m.AreasPage),
      },
      {
        path: ':id',
        loadComponent: () => import('./pages/area.page').then((m) => m.AreaPage),
      },
    ],
  },
];
