import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastService } from './core/toast.service';
import { CommandPaletteComponent } from './shared/command-palette';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CommandPaletteComponent],
  template: `
    <router-outlet />
    <dg-command-palette />
    <div class="toast-container" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="dg-toast" [class.success]="t.type==='success'" [class.error]="t.type==='error'" role="status">
          <div style="flex:1;min-width:0">
            <div class="t-title">{{ t.title }}</div>
            <div class="t-msg">{{ t.message }}</div>
          </div>
          <button class="dg-btn sm ghost" (click)="toast.dismiss(t.id)" aria-label="Dismiss">×</button>
        </div>
      }
    </div>
  `,
  styleUrl: './app.scss',
})
export class App {
  constructor(public toast: ToastService) {}
}
