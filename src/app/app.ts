import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Toast } from 'primeng/toast';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { SnackbarComponent } from './shared/components/mobile/snackbar.component';
import { ActionSheetComponent } from './shared/components/mobile/action-sheet.component';
import { isTouch } from './core/utils/haptic';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toast, ConfirmDialog, SnackbarComponent, ActionSheetComponent],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = signal('synap-frontend');
  /** Se decide una vez: un dispositivo no cambia de puntero mientras la app está abierta. */
  protected readonly touch = isTouch();
}
