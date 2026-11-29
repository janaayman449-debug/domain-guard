import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { Chart, ChartConfiguration, registerables } from 'chart.js';
Chart.register(...registerables);

@Component({
  selector: 'dg-chart-card',
  standalone: true,
  templateUrl: './chart-card.html',
  styleUrl: './chart-card.css'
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
