import { Component, computed, input } from '@angular/core';
import { statusClass } from '../../core/utils';

@Component({
  selector: 'dg-badge',
  standalone: true,
  templateUrl: './status-badge.html',
  styleUrl: './status-badge.css'
})
export class StatusBadgeComponent {
  value = input.required<string>();
  cls = computed(() => statusClass(this.value()));
}
