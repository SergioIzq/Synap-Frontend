import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { AuthStore } from '../stores/auth.store';
import { routeAnimations } from '../animations/route.animations';
import { SynapLogoComponent } from '../../shared/components/synap-logo.component';
import { AreasStore } from '../../features/areas/store/areas.store';
import { MobileUxService } from '../services/mobile-ux.service';
import { PullToRefreshComponent } from '../../shared/components/mobile/pull-to-refresh.component';
import { OfflineBannerComponent } from '../../shared/components/mobile/offline-banner.component';
import { haptic } from '../utils/haptic';
import { CommandPaletteComponent } from '../../shared/components/command-palette.component';
import { CommandPaletteService } from '../services/command-palette.service';
import { InboxCountStore } from '../stores/inbox-count.store';
import { FocusStore } from '../stores/focus.store';
import { PullToRefreshService } from '../services/pull-to-refresh.service';
import { FocusTimerComponent } from '../../features/focus/components/focus-timer.component';
import { StartFocusDialogComponent } from '../../features/focus/components/start-focus-dialog.component';
import { CreateTaskDialogComponent } from './create-task-dialog.component';
import { INBOX_PATH, MORE_GROUPS, NAV_GROUPS, SETTINGS_NAV, TAB_NAV } from './nav';

/** Las páginas que pueden mostrar una tarea creada desde «Crear» o su tiempo reservado. */
const TASK_PAGES = ['/app/hoy', '/app/calendar', '/app/ambitos'];

/**
 * Both navigations are always rendered and CSS picks one at the 768px breakpoint
 * (mobile-and-ux-polish design.md Decision 1) - no BreakpointObserver, so there's no
 * layout flash while Angular boots.
 */
@Component({
  selector: 'app-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    SynapLogoComponent,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ButtonModule,
    CreateTaskDialogComponent,
    MenuModule,
    PullToRefreshComponent,
    OfflineBannerComponent,
    CommandPaletteComponent,
    FocusTimerComponent,
    StartFocusDialogComponent,
  ],
  animations: [routeAnimations],
  styles: [`
    :host {
      display: flex;
      height: 100vh;
      height: 100dvh;
      overflow: hidden;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      color: var(--p-primary-color);

      span { font-size: var(--synap-text-lg); font-weight: 800; letter-spacing: -0.03em; color: var(--p-text-color); line-height: 1; }
    }

    /* ─── Panel lateral ─── */
    .sidebar {
      width: 232px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 1.4rem 0.9rem;
      overflow-y: auto;
      scrollbar-width: thin;

      > * { flex-shrink: 0; }
      .brand { margin: 0 0.6rem 1rem; }
    }

    .create { margin-bottom: 0.4rem; }
    .create ::ng-deep .p-button { width: 100%; justify-content: flex-start; padding: 0.6rem 0.9rem; font-weight: 700; }

    .nav-group { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
    .group-label { margin: 0.8rem 0.65rem 0.15rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .nav-link {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      width: 100%;
      padding: 0.42rem 0.65rem;
      border: 0;
      border-radius: var(--synap-radius-control);
      background: none;
      color: var(--p-text-color);
      font: inherit;
      font-size: var(--synap-text-sm);
      text-align: left;
      text-decoration: none;
      cursor: pointer;

      i { color: var(--p-text-muted-color); }
      kbd { margin-left: auto; font-family: inherit; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }
      &:hover { background: color-mix(in srgb, var(--p-text-color) 6%, transparent); }
      &.active { background: var(--p-content-background); font-weight: 700; i { color: var(--p-primary-color); } }
      &:focus-visible { outline-offset: -2px; }
    }

    /* Pendientes de la bandeja junto a su enlace (specs/bandeja «Contador en la navegación»). */
    .count {
      margin-left: auto;
      min-width: 1.35rem;
      padding: 0 0.4rem;
      border-radius: var(--synap-radius-pill);
      background: var(--p-primary-color);
      color: var(--p-primary-contrast-color);
      font-size: var(--synap-text-xs);
      font-weight: 700;
      line-height: 1.35rem;
      text-align: center;
    }
    .bottom-link { position: relative; }
    .bottom-link .count { position: absolute; top: 0.15rem; left: calc(50% + 0.4rem); margin: 0; min-width: 1.2rem; padding: 0 0.3rem; line-height: 1.2rem; }

    /* Empuja Configuración y Cerrar sesión al fondo del panel. */
    .sidebar-spacer { flex: 1 0 0.75rem; }

    /* ─── Mobile header + bottom nav ─── */
    .mobile-header, .bottom-nav { display: none; }

    .content {
      flex: 1;
      overflow-y: auto;
      padding: 2rem;
      scroll-behavior: smooth;
      position: relative;
    }

    /* Todas las páginas empiezan en el mismo sitio; Calendario, Ámbitos y Asistente usan todo el ancho. */
    .route-wrapper { position: relative; max-width: 1320px; }
    .route-wrapper.wide { max-width: none; }

    @media (max-width: 767px) {
      :host { flex-direction: column; }

      .sidebar { display: none; }

      .mobile-header {
        display: flex;
        align-items: center;
        flex-shrink: 0;
        height: calc(var(--synap-mobile-header-h) + env(safe-area-inset-top));
        padding: env(safe-area-inset-top) 1rem 0;
        .brand { gap: 0.5rem; }
      }

      .content {
        padding: 1rem 1rem calc(var(--synap-bottom-nav-h) + env(safe-area-inset-bottom) + 1.25rem);
      }

      .bottom-nav {
        display: flex;
        position: fixed;
        inset: auto 0 0 0;
        z-index: 100;
        height: calc(var(--synap-bottom-nav-h) + env(safe-area-inset-bottom));
        padding-bottom: env(safe-area-inset-bottom);
        background: color-mix(in srgb, var(--p-content-background) 94%, transparent);
        backdrop-filter: blur(12px);
        border-top: 1px solid var(--p-content-border-color);
      }

      .bottom-link {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.25rem;
        color: var(--p-text-muted-color);
        text-decoration: none;
        font-size: var(--synap-text-xs);
        font-weight: 500;
        -webkit-tap-highlight-color: transparent;

        i { font-size: var(--synap-text-lg); }
        &.active { color: var(--p-primary-color); font-weight: 700; }
        &:active { transform: scale(0.92); }
        &:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -4px; border-radius: 0.75rem; }
      }

      /* Botones (no enlaces) de la barra: «+» y «Más». */
      button.bottom-link {
        border: 0;
        padding: 0;
        background: none;
        font: inherit;
        font-size: var(--synap-text-xs);
        cursor: pointer;
      }

      .bottom-nav, .bottom-link {
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        transition: color 0.12s ease-out, transform 0.12s ease-out;
      }

      .compose-btn {
        display: grid;
        place-items: center;
        width: 2.9rem;
        height: 2.9rem;
        border-radius: 50%;
        color: var(--p-primary-contrast-color);
        background: var(--p-primary-color);
        box-shadow: 0 4px 14px color-mix(in srgb, var(--p-primary-color) 40%, transparent);
        i { font-size: var(--synap-text-lg); }
      }
    }

    /* El contenido no rebota ni arrastra la página entera al llegar al borde. */
    .content { overscroll-behavior-y: contain; }
  `],
  template: `

    <aside class="sidebar">
      <div class="brand">
        <app-synap-logo />
        <span>Synap</span>
      </div>

      <p-button class="create" label="Crear" icon="pi pi-plus" (onClick)="createMenu.toggle($event)" />
      <p-menu #createMenu [model]="createItems" [popup]="true" appendTo="body" />

      <button type="button" class="nav-link" (click)="openSearch()">
        <i class="pi pi-search" aria-hidden="true"></i>
        Buscar
        <kbd>{{ searchShortcut }}</kbd>
      </button>

      <nav aria-label="Secciones">
        @for (group of groups; track group.label) {
          <p class="group-label" [id]="'nav-' + $index">{{ group.label }}</p>
          <ul class="nav-group" [attr.aria-labelledby]="'nav-' + $index">
            @for (item of group.items; track item.path) {
              <li>
                <a class="nav-link" [routerLink]="item.path" routerLinkActive="active" ariaCurrentWhenActive="page">
                  <i [class]="item.icon" aria-hidden="true"></i>
                  {{ item.label }}
                  @if (item.path === inboxPath && inboxCount.count() > 0) {
                    <span class="count" [attr.aria-label]="inboxCount.count() + ' pendientes'">{{ inboxCount.count() }}</span>
                  }
                </a>
              </li>
            }
          </ul>
        }
      </nav>

      <div class="sidebar-spacer"></div>

      <a class="nav-link" [routerLink]="settings.path" routerLinkActive="active" ariaCurrentWhenActive="page">
        <i [class]="settings.icon" aria-hidden="true"></i>
        {{ settings.label }}
      </a>
      <button type="button" class="nav-link" (click)="logout()">
        <i class="pi pi-sign-out" aria-hidden="true"></i>
        Cerrar sesión
      </button>
    </aside>

    <header class="mobile-header">
      <div class="brand">
        <app-synap-logo [size]="22" />
        <span>Synap</span>
      </div>
    </header>

    <app-offline-banner />
    <app-pull-to-refresh />

    <div class="synap-center" [class.with-focus]="focus.session() || focus.rest() || focus.notice()">
      <app-focus-timer />
      <main class="content">
        <div class="route-wrapper" [class.wide]="wide()" [@routeAnimation]="routeKey()">
          <router-outlet />
        </div>
      </main>
    </div>

    <!-- Móvil: cuatro pestañas, «+» para capturar y «Más» con el resto (specs/web-experience). -->
    <nav class="bottom-nav" aria-label="Navegación principal">
      @for (item of tabs.slice(0, 2); track item.path) {
        <a class="bottom-link" [routerLink]="item.path" routerLinkActive="active">
          <i [class]="item.icon"></i>
          {{ item.label }}
        </a>
      }
      <button type="button" class="bottom-link" aria-label="Nueva nota" (click)="compose()">
        <span class="compose-btn"><i class="pi pi-plus"></i></span>
      </button>
      @for (item of tabs.slice(2); track item.path) {
        <a class="bottom-link" [routerLink]="item.path" routerLinkActive="active">
          <i [class]="item.icon"></i>
          {{ item.label }}
        </a>
      }
      <button type="button" class="bottom-link" [class.active]="moreActive()" aria-haspopup="dialog"
        [attr.aria-expanded]="moreOpen()" (click)="moreOpen.set(true)">
        <i class="pi pi-ellipsis-h"></i>
        Más
        @if (inboxCount.count() > 0) {
          <span class="count" [attr.aria-label]="inboxCount.count() + ' pendientes en la bandeja'">{{ inboxCount.count() }}</span>
        }
      </button>
    </nav>

    @if (moreOpen()) {
      <div class="synap-sheet-mask" (click)="moreOpen.set(false)"></div>
      <div class="synap-sheet more-sheet" role="dialog" aria-modal="true" aria-label="Más secciones">
        <div class="synap-sheet-group">
          <div class="synap-sheet-header"><div class="synap-sheet-title">Más</div></div>
          <button type="button" class="synap-sheet-button" (click)="moreOpen.set(false); openSearch()">
            <i class="pi pi-search"></i>
            Buscar
          </button>
          @for (group of moreGroups; track group.label) {
            <div class="sheet-label">{{ group.label }}</div>
            @for (item of group.items; track item.path) {
              <a class="synap-sheet-button" [routerLink]="item.path" routerLinkActive="active" (click)="moreOpen.set(false)">
                <i [class]="item.icon" aria-hidden="true"></i>
                {{ item.label }}
                @if (item.path === inboxPath && inboxCount.count() > 0) {
                  <span class="count" style="margin-left: 0">{{ inboxCount.count() }}</span>
                }
              </a>
            }
          }
          <a class="synap-sheet-button" [routerLink]="settings.path" routerLinkActive="active" (click)="moreOpen.set(false)">
            <i [class]="settings.icon" aria-hidden="true"></i>
            {{ settings.label }}
          </a>
          <button type="button" class="synap-sheet-button synap-sheet-danger" (click)="moreOpen.set(false); logout()">
            <i class="pi pi-sign-out"></i>
            Cerrar sesión
          </button>
        </div>
        <button type="button" class="synap-sheet-button synap-sheet-cancel" (click)="moreOpen.set(false)">Cancelar</button>
      </div>
    }

    <app-command-palette />
    <app-create-task-dialog (changed)="taskChanged()" />
    <app-start-focus-dialog />
  `,
})
export class AppShellComponent {
  private readonly authStore = inject(AuthStore);
  private readonly areasStore = inject(AreasStore);
  private readonly router = inject(Router);
  private readonly palette = inject(CommandPaletteService);

  /** El atajo como se escribe en este sistema. */
  protected readonly searchShortcut = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘K' : 'Ctrl K';

  protected readonly groups = NAV_GROUPS;
  protected readonly moreGroups = MORE_GROUPS;
  protected readonly tabs = TAB_NAV;
  protected readonly settings = SETTINGS_NAV;
  protected readonly inboxPath = INBOX_PATH;

  private readonly pageReload = inject(PullToRefreshService);
  private readonly taskDialog = viewChild.required(CreateTaskDialogComponent);
  protected readonly createItems: MenuItem[] = [
    { label: 'Nota', icon: 'pi pi-book', command: () => this.compose() },
    { label: 'Tarea', icon: 'pi pi-check-square', command: () => this.taskDialog().open() },
  ];
  protected readonly inboxCount = inject(InboxCountStore);
  protected readonly focus = inject(FocusStore);
  protected readonly moreOpen = signal(false);

  /**
   * Animation state = the current path, updated on NavigationEnd (outside change detection).
   * Reading it from the outlet during the check - or bumping a counter in (activate) - changed
   * the bound value mid-check on first load (NG0100 in dev mode). Starts at the navigation in
   * progress so the first page doesn't animate.
   */
  protected readonly routeKey = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => pathOf(event.urlAfterRedirects)),
    ),
    { initialValue: pathOf(this.router.getCurrentNavigation()?.finalUrl?.toString() ?? this.router.url) },
  );

  private readonly currentPath = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => pathOf(event.urlAfterRedirects)),
    ),
    { initialValue: pathOf(this.router.url) },
  );
  protected readonly moreActive = computed(() =>
    [...MORE_GROUPS.flatMap((group) => group.items), SETTINGS_NAV].some((item) => this.currentPath().startsWith(item.path)),
  );
  protected readonly wide = computed(() => /^\/app\/(calendar|ambitos|assistant)/.test(this.currentPath()));

  constructor() {
    inject(MobileUxService).start(inject(DestroyRef));
    void this.inboxCount.refresh();
    this.focus.connect(inject(DestroyRef));
  }

  /** Al volver a la pestaña: una captura de Telegram o del Atajo pudo llegar mientras tanto. */
  @HostListener('document:visibilitychange')
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') void this.inboxCount.refresh();
  }

  /** «+» de la barra y «Crear › Nota»: el mismo formulario que el atajo «n». */
  protected compose(): void {
    haptic('light');
    void this.router.navigate(['/app/notes'], { queryParams: { compose: 1 } });
  }

  /**
   * Ctrl/Cmd+K opens the search palette; "n" opens the note composer from any page (specs/web-experience "Keyboard shortcut to
   * create a note") - never while the user is typing in a field.
   */
  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    // Ctrl/Cmd+K abre la búsqueda aunque el foco esté en un campo (busqueda-global D3).
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.palette.open();
      return;
    }

    if (event.key !== 'n' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;

    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;

    event.preventDefault();
    void this.router.navigate(['/app/notes'], { queryParams: { compose: 1 } });
  }

  /** Una tarea creada desde «Crear», o el tiempo que se le reserva, puede verse en la página abierta. */
  protected taskChanged(): void {
    if (TASK_PAGES.some((page) => this.currentPath().startsWith(page))) void this.pageReload.reload();
  }

  protected openSearch(): void {
    this.palette.open();
  }

  logout(): void {
    // El árbol es del usuario que sale: el siguiente en este dispositivo no debe verlo.
    this.areasStore.reset();
    this.inboxCount.reset();
    this.focus.reset();
    this.palette.close();
    this.authStore.logout();
    void this.router.navigate(['/auth/login']);
  }
}

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}
