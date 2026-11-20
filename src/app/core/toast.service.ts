import { Injectable, signal } from '@angular/core';
import { Toast } from './models';

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);

  show(title: string, message: string, type: Toast['type'] = 'info', ms = 3200): void {
    const id = crypto.randomUUID();
    this.toasts.update((t) => [...t, { id, title, message, type }]);
    setTimeout(() => this.dismiss(id), ms);
  }

  success(title: string, message: string): void { this.show(title, message, 'success'); }
  error(title: string, message: string): void { this.show(title, message, 'error', 4500); }
  info(title: string, message: string): void { this.show(title, message, 'info'); }

  dismiss(id: string): void {
    this.toasts.update((t) => t.filter((x) => x.id !== id));
  }
}
