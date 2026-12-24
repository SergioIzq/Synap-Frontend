import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { providePrimeNG } from 'primeng/config';
import { ConfirmationService, MessageService } from 'primeng/api';

import { routes } from './app.routes';
import { PRIMENG_ES } from './core/primeng-es';
import { SynapTheme } from './core/theme';
import { ThemeService } from './core/services/theme.service';
import { AppUpdateService } from './core/services/app-update.service';
import { provideServiceWorker } from '@angular/service-worker';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { loadingInterceptor } from './core/interceptors/loading.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(
      withXhr(),
      withInterceptors([authInterceptor, errorInterceptor, loadingInterceptor]),
    ),
    provideAnimationsAsync(),
    // Instantiate eagerly so the OS light/dark listener runs on every page, not just Settings.
    provideAppInitializer(() => void inject(ThemeService)),
    // Picks up new deployments without the user having to reload (see AppUpdateService).
    provideAppInitializer(() => inject(AppUpdateService).start()),
    // App-wide so any page can raise a toast or a confirmation; rendered once in app-shell.
    MessageService,
    ConfirmationService,
    providePrimeNG({ translation: PRIMENG_ES, theme: { preset: SynapTheme, options: { darkModeSelector: '.app-dark' } } }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
