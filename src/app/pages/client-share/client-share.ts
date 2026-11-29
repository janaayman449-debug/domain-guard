import { Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { ApiSharedClientView } from '../../core/api.types';
import { ApiService } from '../../core/api.service';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { formatDate } from '../../core/utils';

@Component({
  standalone: true,
  imports: [RouterLink, StatusBadgeComponent],
  templateUrl: './client-share.html',
  styleUrl: './client-share.css',
})
export class ClientSharePageComponent {
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);
  private token = toSignal(this.route.paramMap.pipe(map((params) => params.get('token') || '')), {
    initialValue: '',
  });
  loading = signal(true);
  errorMessage = signal('');
  data = signal<ApiSharedClientView | null>(null);
  private loadedToken = '';

  constructor() {
    effect(() => {
      const token = this.token();
      if (token && token !== this.loadedToken) {
        this.loadedToken = token;
        void this.load(token);
      }
    });
  }

  fmt = formatDate;

  async load(token = this.token()): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const response = await this.api.get<ApiSharedClientView>(`/public/shares/${token}`);
      this.data.set(response.data);
    } catch (error) {
      this.data.set(null);
      this.errorMessage.set(error instanceof Error ? error.message : 'This share link could not be opened.');
    } finally {
      this.loading.set(false);
    }
  }

  domainClass(value: string): string {
    return value.toLowerCase().replace(/\s+/g, '-');
  }
}
