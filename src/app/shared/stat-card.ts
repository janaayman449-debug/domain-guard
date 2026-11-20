import { Component, input } from '@angular/core';

@Component({
  selector: 'dg-stat-card',
  standalone: true,
  template: `
    <div class="dg-card stat" [style.--accent]="accent()">
      <div class="stat-top">
        <div class="label">{{ label() }}</div>
        <div class="icon" aria-hidden="true">{{ icon() }}</div>
      </div>
      <div class="value">{{ value() }}</div>
      @if (sub()) { <div class="sub muted">{{ sub() }}</div> }
    </div>
  `,
  styles: [`
    .stat{padding:1.15rem 1.2rem 1.2rem;position:relative;overflow:hidden;transition:transform .22s ease,box-shadow .22s ease,border-color .22s ease;min-height:132px}
    .stat:hover{transform:translateY(-3px);box-shadow:var(--glow-strong);border-color:var(--border-strong)}
    .stat::before{content:'';position:absolute;left:0;top:16%;bottom:16%;width:3px;border-radius:99px;background:linear-gradient(180deg,var(--accent,var(--neon)),transparent);opacity:.9;box-shadow:0 0 16px color-mix(in srgb,var(--accent,var(--neon)) 40%,transparent)}
    .stat::after{content:'';position:absolute;right:-46px;top:-46px;width:180px;height:180px;background:radial-gradient(circle,color-mix(in srgb,var(--accent,var(--neon)) 16%,transparent),transparent 66%);pointer-events:none}
    .stat-top{display:flex;align-items:center;justify-content:space-between;gap:.5rem;position:relative;z-index:1}
    .label{color:var(--text-muted);font-size:.65rem;text-transform:uppercase;letter-spacing:.11em;font-family:var(--mono)}
    .icon{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;color:var(--accent,var(--neon));background:linear-gradient(145deg,color-mix(in srgb,var(--accent,var(--neon)) 15%,transparent),rgba(148,163,255,.025));border:1px solid color-mix(in srgb,var(--accent,var(--neon)) 24%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);font-size:1rem}
    .value{font-size:2.25rem;font-weight:800;margin-top:.45rem;line-height:1;font-family:var(--display);letter-spacing:-.04em;position:relative;z-index:1;background:linear-gradient(180deg,#fff 20%,#c7d2fe 100%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
    .sub{font-size:.76rem;margin-top:.3rem;position:relative;z-index:1}
  `]
})
export class StatCardComponent {
  label = input('');
  value = input<string | number>('');
  sub = input('');
  icon = input('◈');
  accent = input('var(--neon)');
}
