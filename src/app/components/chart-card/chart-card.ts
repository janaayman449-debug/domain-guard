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
  empty = false;
  limited = false;
  limitedValue = '';
  limitedLabel = '';
  ngAfterViewInit() { this.render(); }
  ngOnChanges(changes: SimpleChanges) {
    this.analyze();
    if (!changes['config']?.firstChange) this.render();
  }
  ngOnDestroy() { this.chart?.destroy(); }
  private render() {
    if (!this.config) return;
    this.analyze();
    this.chart?.destroy();
    this.chart = undefined;
    if (this.empty || this.limited || !this.canvas) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const cfg = structuredClone(this.config);
    (cfg.options ??= {}).responsive = true;
    (cfg.options as any).maintainAspectRatio = false;
    if (prefersReduced) (cfg.options as any).animation = false;
    (cfg.options as any).plugins ??= {};
    (cfg.options as any).plugins.legend ??= { labels: { color: '#A1A1AA', font: { family: "'IBM Plex Mono', monospace", size: 11 } } };
    if ((cfg as any).options?.scales) {
      for (const s of Object.values((cfg as any).options.scales) as any[]) {
        s.ticks = { ...(s.ticks||{}), color: '#8A8A94', font: { family: "'IBM Plex Mono', monospace", size: 10 } };
        s.grid = { ...(s.grid||{}), color: 'rgba(255,255,255,.07)' };
        s.border = { ...(s.border||{}), color: 'rgba(255,255,255,.11)' };
      }
    }
    this.chart = new Chart(this.canvas.nativeElement, cfg);
  }
  private analyze(): void {
    const datasets = this.config?.data?.datasets ?? [];
    const labels = this.config?.data?.labels ?? [];
    let points = 0;
    let value = 0;
    let label = '';
    datasets.forEach((ds: any) => {
      const data = Array.isArray(ds?.data) ? ds.data : [];
      data.forEach((v: any, index: number) => {
        if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
          points += 1;
          value = v;
          const candidate = Array.isArray(labels) ? labels[index] : undefined;
          if (typeof candidate === 'string') label = candidate;
        }
      });
    });
    this.empty = points === 0;
    // A single populated slice/bar reads as a full ring and exaggerates its
    // share, so show the real value as a compact figure instead.
    this.limited = points === 1;
    this.limitedValue = this.limited ? String(value) : '';
    this.limitedLabel = this.limited ? label : '';
  }
}
