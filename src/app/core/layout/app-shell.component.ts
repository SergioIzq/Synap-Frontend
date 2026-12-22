import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { ButtonModule } from 'primeng/button';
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

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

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
    PullToRefreshComponent,
    OfflineBannerComponent,
    CommandPaletteComponent,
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
      gap: 0.625rem;

      span {
        font-size: 1.25rem;
        font-weight: 700;
        letter-spacing: -0.025em;
        color: var(--synap-sidebar-brand);
        line-height: 1;
      }
    }

    /* ─── Desktop sidebar ─── */
    .sidebar {
      width: 220px;
      min-width: 220px;
      background: var(--synap-sidebar-bg);
      box-shadow: var(--synap-sidebar-shadow);
      display: flex;
      flex-direction: column;
      padding: 1.5rem 1rem;
      gap: 0.5rem;

      .brand { margin: 0 0.25rem 1.5rem; }
    }

    .nav-link {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.6rem 0.75rem;
      border-radius: var(--p-border-radius, 6px);
      color: var(--synap-nav-text);
      text-decoration: none;
      font-size: 0.95rem;
      transition: background 0.15s, color 0.15s;

      &:hover { background: var(--synap-nav-hover-bg); color: var(--synap-nav-text-active); }
      &.active { background: var(--synap-nav-active-bg); color: var(--synap-nav-text-active); font-weight: 600; }
    }

    /* Pendientes de la bandeja junto a su enlace (specs/bandeja «Contador en la navegación»). */
    .count {
      margin-left: auto;
      min-width: 1.35rem;
      padding: 0 0.4rem;
      border-radius: 999px;
      background: var(--p-primary-color);
      color: var(--p-primary-contrast-color);
      font-size: 0.72rem;
      font-weight: 700;
      line-height: 1.35rem;
      text-align: center;
    }
    .bottom-link { position: relative; }
    .bottom-link .count { position: absolute; top: 0.2rem; left: calc(50% + 0.4rem); margin: 0; min-width: 1.1rem; line-height: 1.1rem; font-size: 0.62rem; }

    .sidebar-spacer { flex: 1; }

    /* El árbol de ámbitos ocupa el hueco libre y se desplaza solo él (specs/web-experience). */
    /* Empuja Configuración y Cerrar sesión al fondo del panel. */
    .sidebar-spacer { flex: 1; }

    /* ─── Mobile header + bottom nav ─── */
    .mobile-header, .bottom-nav { display: none; }

    .content {
      flex: 1;
      overflow-y: auto;
      padding: 2rem;
      scroll-behavior: smooth;
      position: relative;
    }

    .route-wrapper { position: relative; }

    @media (max-width: 767px) {
      :host { flex-direction: column; }

      .sidebar { display: none; }

      .mobile-header {
        display: flex;
        align-items: center;
        flex-shrink: 0;
        height: calc(var(--synap-mobile-header-h) + env(safe-area-inset-top));
        padding: env(safe-area-inset-top) 1rem 0;
        background: var(--synap-mobile-header-bg);
        .brand { gap: 0.5rem; }
        .brand span { font-size: 1rem; }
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
        background: var(--synap-mobile-bar-bg);
        backdrop-filter: blur(12px);
        border-top: 1px solid var(--synap-mobile-bar-border);
      }

      .bottom-link {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.25rem;
        color: var(--synap-mobile-nav-text);
        text-decoration: none;
        font-size: 0.7rem;
        font-weight: 500;
        -webkit-tap-highlight-color: transparent;

        i { font-size: 1.2rem; }
        &.active { color: var(--synap-mobile-nav-active); font-weight: 700; }
        &:active { transform: scale(0.92); }
        &:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -4px; border-radius: 0.75rem; }
      }

      /* Botones (no enlaces) de la barra: «+» y «Más». */
      button.bottom-link {
        border: 0;
        padding: 0;
        background: none;
        font: inherit;
        font-size: 0.7rem;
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
        color: #fff;
        background: var(--p-primary-color);
        box-shadow: 0 4px 14px color-mix(in srgb, var(--p-primary-color) 40%, transparent);
        i { font-size: 1.2rem; }
      }
    }

    /* El contenido no rebota ni arrastra la página entera al llegar al borde. */
    .content { overscroll-behavior-y: contain; }

    .synap-sheet-button.active { font-weight: 700; }

    /* Botón de búsqueda de la barra lateral (busqueda-global D3). */
    .search-btn {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      margin: 0 0 0.75rem;
      padding: 0.45rem 0.7rem;
      border: 1px solid var(--p-content-border-color);
      border-radius: 8px;
      background: transparent;
      color: var(--p-text-muted-color);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
      kbd { margin-left: auto; font-family: inherit; font-size: 0.72rem; opacity: 0.8; }
    }
  `],
  template: `

    <aside class="sidebar">
      <div class="brand">
        <app-synap-logo />
        <span>Synap</span>
      </div>

      <button type="button" class="search-btn" aria-label="Buscar" (click)="openSearch()">
        <i class="pi pi-search" aria-hidden="true"></i>
        Buscar
        <kbd>{{ searchShortcut }}</kbd>
      </button>

      @for (item of sideNav; track item.path) {
        <a class="nav-link" [routerLink]="item.path" routerLinkActive="active">
          <i [class]="item.icon"></i>
          {{ item.label }}
          @if (item.path === inboxNav.path && inboxCount.count() > 0) {
            <span class="count" [attr.aria-label]="inboxCount.count() + ' pendientes'">{{ inboxCount.count() }}</span>
          }
        </a>
      }

      <div class="sidebar-spacer"></div>

      <a class="nav-link" [routerLink]="settingsNav.path" routerLinkActive="active">
        <i [class]="settingsNav.icon"></i>
        {{ settingsNav.label }}
      </a>

      <p-button
        label="Cerrar sesión"
        icon="pi pi-sign-out"
        severity="secondary"
        [text]="true"
        size="small"
        (onClick)="logout()"
        styleClass="logout-btn"
      />
    </aside>

    <header class="mobile-header">
      <div class="brand">
        <app-synap-logo [size]="22" />
        <span>Synap</span>
      </div>
    </header>

    <app-offline-banner />
    <app-pull-to-refresh />

    <main class="content">
      <div class="route-wrapper" [@routeAnimation]="routeKey()">
        <router-outlet />
      </div>
    </main>

    <!-- Móvil: cuatro pestañas, «+» para capturar y «Más» con el resto (specs/web-experience). -->
    <nav class="bottom-nav" aria-label="Navegación principal">
      @for (item of tabNav.slice(0, 2); track item.path) {
        <a class="bottom-link" [routerLink]="item.path" routerLinkActive="active">
          <i [class]="item.icon"></i>
          {{ item.label }}
        </a>
      }
      <button type="button" class="bottom-link" aria-label="Nueva nota" (click)="compose()">
        <span class="compose-btn"><i class="pi pi-plus"></i></span>
      </button>
      @for (item of tabNav.slice(2); track item.path) {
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
      <div class="synap-sheet" role="dialog" aria-modal="true" aria-label="Más secciones">
        <div class="synap-sheet-group">
          <div class="synap-sheet-header"><div class="synap-sheet-title">Más</div></div>
          <button type="button" class="synap-sheet-button" (click)="moreOpen.set(false); openSearch()">
            <i class="pi pi-search"></i>
            Buscar
          </button>
          @for (item of moreNav; track item.path) {
            <a class="synap-sheet-button" [routerLink]="item.path" routerLinkActive="active" (click)="moreOpen.set(false)">
              <i [class]="item.icon"></i>
              {{ item.label }}
              @if (item.path === inboxNav.path && inboxCount.count() > 0) {
                <span class="count">{{ inboxCount.count() }}</span>
              }
            </a>
          }
          <button type="button" class="synap-sheet-button synap-sheet-danger" (click)="moreOpen.set(false); logout()">
            <i class="pi pi-sign-out"></i>
            Cerrar sesión
          </button>
        </div>
        <button type="button" class="synap-sheet-button synap-sheet-cancel" (click)="moreOpen.set(false)">Cancelar</button>
      </div>
    }

    <app-command-palette />
  `,
})
export class AppShellComponent {
  private readonly authStore = inject(AuthStore);
  private readonly areasStore = inject(AreasStore);
  private readonly router = inject(Router);
  private readonly palette = inject(CommandPaletteService);

  /** El atajo como se escribe en este sistema. */
  protected readonly searchShortcut = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘K' : 'Ctrl K';

  /** «Hoy» va primero: es la página de inicio (vista-hoy design.md D8). */
  protected readonly mainNav: NavItem[] = [
    { path: '/app/hoy', label: 'Hoy', icon: 'pi pi-sun' },
    { path: '/app/notes', label: 'Notas', icon: 'pi pi-book' },
    { path: '/app/assistant', label: 'Asistente', icon: 'pi pi-comments' },
    { path: '/app/reminders', label: 'Recordatorios', icon: 'pi pi-bell' },
    { path: '/app/calendar', label: 'Calendario', icon: 'pi pi-calendar' },
  ];
  protected readonly settingsNav: NavItem = { path: '/app/settings', label: 'Configuración', icon: 'pi pi-cog' };
  /** El árbol vive dentro de la sección «Ámbitos», no en el panel (ambitos-y-tareas design.md D7). */
  protected readonly areasNav: NavItem = { path: '/app/ambitos', label: 'Ámbitos', icon: 'pi pi-sitemap' };
  /** La bandeja de entrada y la revisión semanal (bandeja-y-revision-semanal D6). */
  protected readonly inboxNav: NavItem = { path: '/app/bandeja', label: 'Bandeja', icon: 'pi pi-inbox' };
  protected readonly reviewNav: NavItem = { path: '/app/revision', label: 'Revisión semanal', icon: 'pi pi-check-circle' };
  /** Los hábitos (habitos design.md D5). */
  protected readonly habitsNav: NavItem = { path: '/app/habitos', label: 'Hábitos', icon: 'pi pi-chart-line' };
  /** El diario (diario design.md D5). */
  protected readonly journalNav: NavItem = { path: '/app/diario', label: 'Diario', icon: 'pi pi-pencil' };
  /** Hoy · Bandeja · Notas · Ámbitos · Hábitos · Diario · Asistente · Recordatorios · Calendario · Revisión semanal. */
  protected readonly sideNav: NavItem[] = [
    this.mainNav[0], this.inboxNav, this.mainNav[1], this.areasNav, this.habitsNav, this.journalNav, ...this.mainNav.slice(2), this.reviewNav,
  ];
  /**
   * Pestañas de la barra inferior: Hoy · Notas · Ámbitos · Asistente, con el «+» tras las dos
   * primeras; el resto va a la hoja «Más» (movil-app-instalada D6, vista-hoy D8).
   */
  protected readonly tabNav: NavItem[] = [this.mainNav[0], this.mainNav[1], this.areasNav, this.mainNav[2]];
  /** En móvil la bandeja y la revisión van a «Más», que lleva el contador de la bandeja. */
  protected readonly moreNav: NavItem[] = [this.inboxNav, this.habitsNav, this.journalNav, this.reviewNav, this.mainNav[3], this.mainNav[4], this.settingsNav];
  protected readonly inboxCount = inject(InboxCountStore);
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
  protected readonly moreActive = computed(() => this.moreNav.some((item) => this.currentPath().startsWith(item.path)));

  constructor() {
    inject(MobileUxService).start(inject(DestroyRef));
    void this.inboxCount.refresh();
  }

  /** Al volver a la pestaña: una captura de Telegram o del Atajo pudo llegar mientras tanto. */
  @HostListener('document:visibilitychange')
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') void this.inboxCount.refresh();
  }

  /** «+» de la barra: el mismo formulario que el atajo «n». */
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

  protected openSearch(): void {
    this.palette.open();
  }

  logout(): void {
    // El árbol es del usuario que sale: el siguiente en este dispositivo no debe verlo.
    this.areasStore.reset();
    this.inboxCount.reset();
    this.palette.close();
    this.authStore.logout();
    void this.router.navigate(['/auth/login']);
  }
}

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}
