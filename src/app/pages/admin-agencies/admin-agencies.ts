import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../core/data.service';
import { Agency } from '../../core/models';
import { formatDate, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { ToastService } from '../../core/toast.service';
import { DialogA11yDirective } from '../../core/dialog-a11y.directive';

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent, DialogA11yDirective],
  templateUrl: './admin-agencies.html',
  styleUrl: './admin-agencies.css'
})
export class AdminAgenciesPageComponent {
  q=signal(''); f=signal('all'); selected=signal<Agency|null>(null);
  filtered=computed(()=>this.data.agencies().filter(a => matches(this.q(),a.name,a.ownerName,a.email) && (this.f()==='all'||a.status===this.f())));
  constructor(public data: DataService, private toast: ToastService) {}
  fmt=formatDate;
  view(a:Agency){ this.selected.set(a); }
  async toggle(a:Agency){
    const next = a.status==='Active' ? 'Suspended' : 'Active';
    try {
      await this.data.setAgencyStatus(a.id, next);
      this.toast.success('Agency updated', `${a.name} is now ${next}.`);
      if (this.selected()?.id === a.id) this.selected.set(this.data.agencyById(a.id) || null);
    } catch (error) {
      this.toast.error('Agency not updated', error instanceof Error ? error.message : 'The request failed.');
    }
  }
}
