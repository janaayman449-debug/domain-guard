import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { Chart, ChartConfiguration, registerables } from 'chart.js';
Chart.register(...registerables);

@Component({
  selector: 'dg-chart-card',
  standalone: true,
  template: `
    <div class="dg-card chart-card">
      <div class="chart-head"><div><div class="title mono">{{ title }}</div>@if(sub){<div class="muted sub">{{ sub }}</div>}</div></div>
      <div class="chart-body"><canvas #canvas></canvas></div>
    </div>
  `,
  styles: [`
    .chart-card{padding:1.15rem 1.2rem 1rem;height:100%;overflow:hidden}
    .chart-card::before{content:'';position:absolute;right:-80px;top:-100px;width:240px;height:240px;border-radius:50%;background:radial-gradient(circle,rgba(124,92,255,.09),transparent 65%);pointer-events:none}
    .chart-head{margin-bottom:.65rem;position:relative;z-index:1}
    .title{font-weight:700;font-size:.72rem;letter-spacing:.1em;text-transform:uppercase;color:var(--text-muted)}
    .sub{font-size:.8rem;margin-top:.22rem}
    .chart-body{position:relative;height:270px}
    @media (max-width:700px){.chart-body{height:230px}}
  `]
})
export class ChartCardComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() title = '';
  @Input() sub = '';
  @Input() config!: ChartConfiguration;
  @ViewChild('canvas') canvas?: ElementRef<HTMLCanvasElement>;
  private chart?: Chart;
  ngAfterViewInit() { this.render(); }
  ngOnChanges(changes: SimpleChanges) { if (!changes['config']?.firstChange) this.render(); }
  ngOnDestroy() { this.chart?.destroy(); }
  private render() {
    if (!this.canvas || !this.config) return;
    this.chart?.destroy();
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const cfg = structuredClone(this.config);
    (cfg.options ??= {}).responsive = true;
    (cfg.options as any).maintainAspectRatio = false;
    if (prefersReduced) (cfg.options as any).animation = false;
    (cfg.options as any).plugins ??= {};
    (cfg.options as any).plugins.legend ??= { labels: { color: '#9aa7c7', font: { family: "'JetBrains Mono', monospace", size: 11 } } };
    if ((cfg as any).options?.scales) {
      for (const s of Object.values((cfg as any).options.scales) as any[]) {
        s.ticks = { ...(s.ticks||{}), color: '#7f8bb0', font: { family: "'JetBrains Mono', monospace", size: 10 } };
        s.grid = { ...(s.grid||{}), color: 'rgba(148,163,255,.075)' };
        s.border = { ...(s.border||{}), color: 'rgba(148,163,255,.13)' };
      }
    }
    this.chart = new Chart(this.canvas.nativeElement, cfg);
  }
}
