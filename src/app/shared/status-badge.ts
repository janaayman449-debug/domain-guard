import { Component, computed, input } from '@angular/core';
import { statusClass } from '../core/utils';

@Component({
  selector: 'dg-badge',
  standalone: true,
  template: `<span class="dg-badge" [class]="cls()"><span class="dot" aria-hidden="true"></span>{{ value() }}</span>`,
  styles: [`.dot{width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 8px currentColor;display:inline-block}`]
})
export class StatusBadgeComponent {
  value = input.required<string>();
  cls = computed(() => statusClass(this.value()));
}
