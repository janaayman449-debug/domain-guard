import { Component, input } from '@angular/core';

@Component({
  selector: 'dg-stat-card',
  standalone: true,
  templateUrl: './stat-card.html',
  styleUrl: './stat-card.css'
})
export class StatCardComponent {
  label = input('');
  value = input<string | number>('');
  sub = input('');
  icon = input('◈');
  accent = input('var(--neon)');
}
