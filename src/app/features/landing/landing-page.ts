import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
  <section class="hero" id="top">
    <canvas #matrix class="matrix-canvas" aria-hidden="true"></canvas>
    <div class="grid-overlay" aria-hidden="true"></div>
    <div class="scan-sweep" aria-hidden="true"></div>
    <div class="ambient" aria-hidden="true"></div>
    <div class="hero-inner">
      <div class="hero-copy">
        <div class="eyebrow mono"><span class="pulse-dot"></span> [SYS] DOMAIN SURVEILLANCE NETWORK // LIVE</div>
        <h1 class="display">
          <span class="line">YOUR DOMAINS.</span>
          <span class="line neon-text glitch" data-text="UNDER CONSTANT WATCH.">UNDER CONSTANT WATCH.</span>
        </h1>
        <p class="subtitle">Intelligent Domain Expiry Monitoring &amp; Renewal Management. A futuristic command center for agencies to track, scan, and renew digital assets before risk becomes outage.</p>
        <div class="cta-row">
          <a class="dg-btn primary" routerLink="/auth/register">INITIALIZE SYSTEM</a>
          <a class="dg-btn" routerLink="/auth/login">EXPLORE PLATFORM</a>
        </div>
        <div class="hero-stats mono">
          <div><strong class="neon-text">SOC</strong><span>Command-center UX</span></div>
          <div><strong class="neon-text">30/7</strong><span>Alert windows</span></div>
          <div><strong class="neon-text">RBAC</strong><span>3 role levels</span></div>
          <div><strong class="neon-text">CSV</strong><span>Export-ready reports</span></div>
        </div>
      </div>
      <div class="hero-visual">
        <div class="cyber-panel radar-card">
          <div class="panel-head mono"><span class="dot-live"></span> DIGITAL RADAR // MONITORING VISUALIZATION</div>
          <div class="radar-wrap">
            <div class="radar" aria-hidden="true">
              <div class="ring"></div><div class="ring r2"></div><div class="ring r3"></div>
              <div class="cross"></div><div class="sweep"></div>
              <span class="blip b1"></span><span class="blip b2 warn"></span><span class="blip b3"></span><span class="blip b4 danger"></span>
            </div>
            <div class="domain-float mono">
              @for (d of floatingDomains(); track d.name) {
                <div class="float-item" [class]="'s-' + d.state"><span class="fd-name">{{ d.name }}</span><span class="fd-meta">{{ d.meta }}</span></div>
              }
            </div>
          </div>
        </div>
        <div class="cyber-panel terminal" aria-label="Illustrative domain monitoring terminal">
          <div class="panel-head mono"><span class="lights"><i></i><i></i><i></i></span> DOMAINGUARD://SCAN_TRACE <span class="tag">ILLUSTRATION</span></div>
          <div class="terminal-body mono">
            @for (line of terminalLines(); track line.id) {
              <div class="t-line" [class.warn]="line.kind==='warn'" [class.info]="line.kind==='info'" [class.sys]="line.kind==='sys'">{{ line.text }}</div>
            }
            <div class="t-line"><span class="caret"></span></div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="features">
    <div class="container">
      <div class="section-head"><div class="kicker mono">// PLATFORM CAPABILITIES</div><h2 class="display">Surveillance-grade domain operations</h2><p>Every module is designed like a monitored asset surface — not a generic admin table.</p></div>
      <div class="features-grid stagger">
        @for (f of features; track f.title) {
          <article class="cyber-panel feature-card hoverable"><div class="f-num mono">{{ f.n }}</div><div class="f-icon">{{ f.icon }}</div><h3>{{ f.title }}</h3><p>{{ f.text }}</p></article>
        }
      </div>
    </div>
  </section>

  <section class="section alt" id="how">
    <div class="container how-grid">
      <div>
        <div class="section-head left"><div class="kicker mono">// HOW DOMAINGUARD WORKS</div><h2 class="display">From registry to renewal</h2></div>
        <ol class="steps">
          @for (s of steps; track s.n) { <li class="cyber-panel"><span class="step-n display">{{ s.n }}</span><div><strong>{{ s.title }}</strong><p>{{ s.text }}</p></div></li> }
        </ol>
      </div>
      <div class="cyber-panel viz-panel scanline-sweep">
        <div class="panel-head mono">DOMAIN MONITORING VISUALIZATION</div>
        <div class="viz-body">
          <div class="viz-flow mono">
            <div class="node">REGISTRY</div><div class="wire"></div><div class="node hot">SCAN</div><div class="wire"></div><div class="node">RISK</div><div class="wire"></div><div class="node">RENEWAL</div>
          </div>
          <div class="bars">
            @for (b of vizBars; track b.l) { <div class="bar-row"><span class="mono">{{b.l}}</span><div class="track"><i [style.width.%]="b.v" [class.warn]="b.w" [class.danger]="b.d"></i></div><span class="mono neon-text">{{b.v}}%</span></div> }
          </div>
          <div class="muted mono" style="font-size:.75rem;margin-top:.8rem">[NOTE] Live checks query authoritative RDAP registries, persist results, and never invent expiry dates.</div>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="security">
    <div class="container security-grid">
      <article class="cyber-panel sec-card"><div class="kicker mono">// SECURITY & RELIABILITY</div><h3 class="display">Controlled access surfaces</h3><p>JWT authentication and server-side authorization separate Super Admin, Agency Owner, and Staff experiences. Tenant data is scoped to a workspace on every request.</p><ul class="mono"><li>[OK] Bcrypt password hashing and JWT sessions</li><li>[OK] Explicit verified/unverified/unknown states</li><li>[OK] Workspace isolation enforced by the API</li></ul></article>
      <article class="cyber-panel sec-card"><div class="kicker mono">// OPERATIONAL SIGNALS</div><h3 class="display">Reliability before renewal risk</h3><p>Monitoring history, failure visibility, expiration countdowns, workflow states, and in-app alerts keep portfolios observable from one command center.</p><ul class="mono"><li>[OK] 30-day / 7-day / expired / failure alerts</li><li>[OK] Renewal pipeline and notes</li><li>[OK] Filter-aware CSV exports</li></ul></article>
    </div>
  </section>

  <section class="section alt" id="stats">
    <div class="container">
      <div class="section-head"><div class="kicker mono">// PLATFORM STATISTICS</div><h2 class="display">Measured visibility</h2></div>
      <div class="stats-grid stagger">
        @for (s of statCards(); track s.label) { <div class="cyber-panel stat-big"><div class="num display neon-text">{{ s.value }}</div><div class="lbl mono">{{ s.label }}</div></div> }
      </div>
      <div class="cta-banner cyber-panel">
        <div><div class="display" style="font-size:1.2rem">Bring every domain under command.</div><div class="muted">Create a workspace and start monitoring with live registry checks.</div></div>
        <a class="dg-btn primary" routerLink="/auth/login">ENTER COMMAND CENTER</a>
      </div>
    </div>
  </section>

  <footer class="footer">
    <div class="container foot-grid">
      <div><div class="brand display">DOMAIN<span class="neon-text">GUARD</span></div><p class="muted">Domain expiry monitoring and renewal management with live RDAP checks, MongoDB persistence, and workspace-scoped access.</p></div>
      <div><strong class="mono">ACCESS</strong><a routerLink="/auth/login">Sign In</a><a routerLink="/auth/register">Initialize System</a></div>
      <div><strong class="mono">PLATFORM</strong><a href="#features">Capabilities</a><a href="#how">How It Works</a><a href="#security">Security</a></div>
    </div>
    <div class="container foot-bottom mono muted">© {{ year }} DOMAINGUARD // LIVE RDAP MONITORING // MONGODB PERSISTENCE // WORKSPACE-SCOPED ACCESS</div>
  </footer>`,
  styles: [`
    .hero{position:relative;min-height:94svh;overflow:hidden;padding:clamp(3.5rem,7vw,7rem) 1.25rem clamp(3rem,6vw,5rem);border-bottom:1px solid var(--border-dim);display:flex;align-items:center;background:transparent}
    .hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:220px;background:linear-gradient(180deg,transparent,rgba(5,6,13,.8));pointer-events:none}
    .matrix-canvas{position:absolute;inset:0;width:100%;height:100%;opacity:.07;pointer-events:none;mix-blend-mode:screen}
    .grid-overlay{position:absolute;inset:0;background:linear-gradient(rgba(148,163,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(148,163,255,.045) 1px,transparent 1px);background-size:58px 58px;mask-image:radial-gradient(ellipse 82% 74% at 68% 42%, #000 18%, transparent 100%);pointer-events:none}
    .scan-sweep{position:absolute;left:0;right:0;top:-30%;height:30%;background:linear-gradient(180deg,transparent,rgba(94,234,212,.045),rgba(124,92,255,.025),transparent);animation:dg-scan 10s linear infinite;pointer-events:none}
    .ambient{position:absolute;inset:0;background:radial-gradient(700px 420px at 12% 18%,rgba(124,92,255,.16),transparent 62%),radial-gradient(640px 400px at 84% 76%,rgba(56,189,248,.11),transparent 62%),radial-gradient(520px 320px at 55% 20%,rgba(94,234,212,.065),transparent 62%);pointer-events:none;animation:dg-drift-a 24s ease-in-out infinite alternate}
    .hero-inner{position:relative;z-index:2;display:grid;grid-template-columns:1.06fr .94fr;gap:clamp(2rem,5vw,5rem);align-items:center;max-width:1320px;margin:0 auto;width:100%}
    .hero-copy{min-width:0}
    .eyebrow{display:inline-flex;align-items:center;gap:.55rem;color:#9df5e7;font-size:.66rem;letter-spacing:.1em;border:1px solid rgba(94,234,212,.17);background:rgba(94,234,212,.06);padding:.45rem .75rem;border-radius:999px;box-shadow:inset 0 1px 0 rgba(255,255,255,.05)}
    .pulse-dot,.dot-live{width:7px;height:7px;border-radius:50%;background:var(--neon);box-shadow:0 0 12px var(--neon);animation:dg-pulse 1.8s infinite;display:inline-block}
    h1{margin:1.35rem 0 1.1rem;font-size:clamp(2.85rem,6vw,5.65rem);line-height:.9;letter-spacing:-.055em;text-transform:uppercase;font-weight:800}
    h1 .line{display:block}
    h1 .line:first-child{color:#fff}
    h1 .line.neon-text{background:linear-gradient(100deg,#a78bfa 4%,#60a5fa 44%,#5eead4 97%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;text-shadow:none}
    .glitch{position:relative}
    .subtitle{color:var(--text-muted);font-size:clamp(.98rem,1.3vw,1.08rem);max-width:60ch;margin:0;line-height:1.75}
    .cta-row{display:flex;gap:.75rem;flex-wrap:wrap;margin-top:1.65rem}
    .hero-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.65rem;margin-top:1.7rem}
    .hero-stats div{padding:.72rem .8rem;border:1px solid var(--border);border-radius:14px;background:linear-gradient(155deg,rgba(148,163,255,.07),rgba(148,163,255,.015));backdrop-filter:blur(14px)}
    .hero-stats strong{display:block;font-size:1.05rem;font-weight:700;background:linear-gradient(100deg,#fff,#9df5e7);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
    .hero-stats span{color:var(--text-dim);font-size:.64rem;letter-spacing:.04em;line-height:1.35;display:block;margin-top:.15rem}
    .hero-visual{display:flex;flex-direction:column;gap:1rem;animation:dg-rise .9s cubic-bezier(.2,.8,.2,1) both}
    .panel-head{padding:.7rem .85rem;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:.55rem;font-size:.64rem;color:var(--text-muted);background:rgba(148,163,255,.035);letter-spacing:.08em}
    .panel-head .tag{margin-left:auto;color:#9df5e7;border:1px solid rgba(94,234,212,.16);background:rgba(94,234,212,.05);padding:.08rem .4rem;border-radius:999px;font-size:.58rem}
    .lights{display:flex;gap:5px}.lights i{width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,.08);display:block}.lights i:first-child{background:#fb7185}.lights i:nth-child(2){background:#fbbf24}.lights i:nth-child(3){background:#34d399}
    .radar-wrap{display:grid;grid-template-columns:188px 1fr;gap:1rem;padding:1rem;align-items:center}
    .radar{position:relative;width:178px;height:178px;border:1px solid rgba(94,234,212,.28);border-radius:50%;background:radial-gradient(circle,rgba(94,234,212,.08),rgba(6,9,20,.3) 70%);box-shadow:0 0 38px rgba(94,234,212,.08),inset 0 0 32px rgba(56,189,248,.05)}
    .ring{position:absolute;inset:18%;border:1px solid rgba(148,163,255,.17);border-radius:50%}.ring.r2{inset:34%}.ring.r3{inset:50%}
    .cross::before,.cross::after{content:'';position:absolute;background:rgba(148,163,255,.13)}.cross::before{left:50%;top:0;bottom:0;width:1px}.cross::after{top:50%;left:0;right:0;height:1px}
    .sweep{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(94,234,212,.34),rgba(124,92,255,.1) 55deg,transparent 95deg,transparent);animation:dg-radar-spin 4.4s linear infinite}
    .blip{position:absolute;width:8px;height:8px;background:var(--neon);box-shadow:0 0 14px var(--neon);border-radius:50%}.blip.b1{top:24%;left:62%}.blip.b2{top:58%;left:34%}.blip.b3{top:38%;left:72%}.blip.b4{top:68%;left:66%}
    .blip.warn{background:var(--warning);box-shadow:0 0 14px var(--warning)}.blip.danger{background:var(--danger);box-shadow:0 0 14px var(--danger)}
    .domain-float{display:flex;flex-direction:column;gap:.48rem;min-width:0}
    .float-item{padding:.55rem .62rem;border:1px solid var(--border-dim);border-radius:10px;background:rgba(6,9,20,.45);display:flex;justify-content:space-between;gap:.5rem;font-size:.68rem}
    .fd-name{color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fd-meta{color:var(--neon)}
    .float-item.s-warn .fd-meta{color:var(--warning)}.float-item.s-danger .fd-meta{color:var(--danger)}
    .terminal-body{padding:.9rem .95rem;min-height:246px;font-size:.75rem;color:#dbe4ff;background:rgba(3,5,14,.72)}
    .t-line{margin:.26rem 0;white-space:pre-wrap;word-break:break-word;animation:dg-fade-in .18s ease}
    .t-line.warn{color:#fcd34d}.t-line.info{color:#a5f3fc}.t-line.sys{color:var(--neon)}
    .caret{display:inline-block;width:8px;height:1em;background:var(--neon);vertical-align:-2px;animation:dg-blink 1s steps(1) infinite;box-shadow:0 0 10px var(--neon)}
    .section{padding:clamp(3.5rem,6vw,6rem) 1.25rem;position:relative}
    .section.alt{background:linear-gradient(180deg,rgba(124,92,255,.055),rgba(56,189,248,.018) 55%,transparent);border-top:1px solid var(--border-dim);border-bottom:1px solid var(--border-dim)}
    .container{max-width:1320px;margin:0 auto}
    .section-head{text-align:center;margin-bottom:clamp(1.8rem,3vw,2.7rem)}.section-head.left{text-align:left}
    .kicker{color:#9df5e7;font-size:.65rem;letter-spacing:.14em;margin-bottom:.55rem;text-transform:uppercase}
    .section-head h2{margin:0;font-size:clamp(1.8rem,3.4vw,3rem);font-weight:800;letter-spacing:-.045em;text-transform:none;line-height:1.06;background:linear-gradient(100deg,#fff 10%,#d8dfff 55%,#9df5e7 100%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
    .section-head p{margin:.65rem auto 0;color:var(--text-muted);max-width:68ch;font-size:.96rem}
    .section-head.left p{margin-left:0}
    .features-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}
    .feature-card{padding:1.45rem;min-height:100%;border-radius:20px;transition:transform .25s ease,border-color .25s ease,box-shadow .25s ease}
    .feature-card:hover{transform:translateY(-4px);border-color:var(--border-strong);box-shadow:var(--glow-strong)}
    .f-num{position:absolute;top:.9rem;right:1rem;color:rgba(148,163,255,.28);font-size:.65rem}
    .f-icon{width:48px;height:48px;border-radius:14px;border:1px solid rgba(94,234,212,.18);display:grid;place-items:center;color:var(--neon);margin-bottom:.9rem;background:linear-gradient(145deg,rgba(94,234,212,.12),rgba(124,92,255,.1));box-shadow:inset 0 1px 0 rgba(255,255,255,.06);font-size:1.15rem}
    .feature-card h3{margin:0 0 .45rem;font-size:1.03rem;font-family:var(--font);font-weight:700;letter-spacing:-.01em}.feature-card p{margin:0;color:var(--text-muted);font-size:.9rem;line-height:1.65}
    .how-grid{display:grid;grid-template-columns:1fr 1fr;gap:clamp(1.2rem,3vw,2.4rem);align-items:start}
    .steps{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:.75rem}
    .steps li{display:flex;gap:.95rem;padding:1.05rem 1.1rem;align-items:flex-start;border-radius:16px}
    .step-n{font-size:1.2rem;min-width:44px;color:transparent;background:linear-gradient(100deg,var(--neon),var(--accent-2));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
    .steps strong{display:block;font-size:.96rem}.steps p{margin:.2rem 0 0;color:var(--text-muted);font-size:.88rem;line-height:1.6}
    .viz-panel .panel-head{background:rgba(148,163,255,.03)}.viz-body{padding:1.2rem}
    .viz-flow{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;margin-bottom:1.2rem}
    .node{padding:.55rem .7rem;border:1px solid var(--border);border-radius:10px;background:rgba(7,10,22,.65);font-size:.65rem}.node.hot{color:var(--neon);border-color:rgba(94,234,212,.34);box-shadow:0 0 24px rgba(94,234,212,.12)}
    .wire{height:1px;flex:1 1 20px;min-width:20px;background:linear-gradient(90deg,rgba(124,92,255,.12),rgba(94,234,212,.55),rgba(124,92,255,.12))}
    .bars{display:flex;flex-direction:column;gap:.65rem}.bar-row{display:grid;grid-template-columns:1fr 2fr auto;gap:.65rem;align-items:center;font-size:.66rem}
    .track{height:9px;background:rgba(148,163,255,.05);border:1px solid var(--border-dim);border-radius:999px;overflow:hidden}.track i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--neon-2),var(--neon));box-shadow:0 0 16px rgba(94,234,212,.22);transition:width .8s ease}
    .track i.warn{background:linear-gradient(90deg,#d97706,var(--warning))}.track i.danger{background:linear-gradient(90deg,#e11d48,var(--danger))}
    .security-grid{display:grid;grid-template-columns:1fr 1fr;gap:1rem}.sec-card{padding:1.55rem;border-radius:20px}.sec-card h3{margin:.3rem 0 .55rem;font-size:1.25rem;letter-spacing:-.03em;text-transform:none}.sec-card p{margin:0;color:var(--text-muted);line-height:1.7}.sec-card ul{margin:1rem 0 0;padding-left:1.1rem;color:var(--text-muted);font-size:.74rem;line-height:1.9}
    .stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1rem}.stat-big{padding:1.8rem 1.2rem;text-align:center;border-radius:20px}.stat-big .num{font-size:2.7rem;letter-spacing:-.04em;background:linear-gradient(100deg,#fff,#9df5e7);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}.stat-big .lbl{color:var(--text-dim);margin-top:.4rem;font-size:.65rem;letter-spacing:.1em}
    .cta-banner{margin-top:1.1rem;padding:clamp(1.4rem,3vw,2.1rem);display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;border-radius:22px;background:linear-gradient(120deg,rgba(124,92,255,.18),rgba(56,189,248,.07) 55%,rgba(94,234,212,.09));box-shadow:0 26px 70px rgba(79,70,229,.12)}
    .footer{padding:3rem 1.25rem 1.2rem;border-top:1px solid var(--border-dim);background:rgba(4,6,14,.55)}
    .foot-grid{display:grid;grid-template-columns:1.4fr .6fr .6fr;gap:1.5rem}.brand{font-size:1.1rem;letter-spacing:-.01em;margin-bottom:.5rem;text-transform:none}
    .foot-grid strong{display:block;color:var(--text);margin-bottom:.55rem;font-size:.66rem;letter-spacing:.12em}.foot-grid a{display:block;color:var(--text-muted);margin:.35rem 0;font-size:.88rem}
    .foot-grid a:hover{color:var(--neon);text-shadow:none}
    .foot-bottom{margin-top:1.6rem;padding-top:1.1rem;border-top:1px solid var(--border-dim);font-size:.62rem;letter-spacing:.04em}
    @media (max-width:1100px){.radar-wrap{grid-template-columns:1fr;justify-items:center}.domain-float{width:100%}}
    @media (max-width:1080px){.hero-inner{grid-template-columns:1fr}.hero-visual{margin-top:.5rem}.hero-copy{max-width:820px}}
    @media (max-width:980px){.hero{min-height:auto;padding-top:4.5rem}.how-grid,.security-grid,.foot-grid{grid-template-columns:1fr}.hero-visual{margin-top:.5rem}.features-grid,.stats-grid{grid-template-columns:1fr 1fr}.hero-stats{grid-template-columns:repeat(2,1fr)}}
    @media (max-width:640px){.features-grid,.stats-grid{grid-template-columns:1fr}.bar-row{grid-template-columns:1fr;gap:.25rem}.hero-stats{grid-template-columns:1fr 1fr}.section{padding-left:1rem;padding-right:1rem}.cta-banner{align-items:flex-start}.stat-big .num{font-size:2.3rem}}
  `]
})
export class LandingPageComponent implements AfterViewInit, OnDestroy {
  @ViewChild('matrix') canvasRef?: ElementRef<HTMLCanvasElement>;
  year = new Date().getFullYear();
  floatingDomains = signal([
    { name: 'example.com', meta: 'ACTIVE', state: 'ok' },
    { name: 'shop.client.io', meta: 'WARN 30D', state: 'warn' },
    { name: 'portal.app.net', meta: 'SCAN OK', state: 'ok' },
    { name: 'legacy-api.co', meta: 'EXPIRED', state: 'danger' },
  ]);
  terminalLines = signal<{ id: number; text: string; kind: 'sys' | 'info' | 'warn' }[]>([]);
  vizBars = [{ l: 'ACTIVE', v: 68, w: false, d: false }, { l: 'EXPIRING', v: 22, w: true, d: false }, { l: 'EXPIRED', v: 7, w: false, d: true }, { l: 'UNKNOWN', v: 3, w: true, d: false }];
  features = [
    { n: '01', icon: '◌', title: 'Live Monitoring', text: 'Authoritative RDAP checks with persisted history, confidence tracking, and explicit failure states.' },
    { n: '02', icon: '⬡', title: 'Domain Registry', text: 'Treat every domain as a monitored digital asset with status, metadata, and expiration context.' },
    { n: '03', icon: '◍', title: 'Alerts Center', text: '30-day, 7-day, expired, and monitoring-failure notifications with severity-aware visibility.' },
    { n: '04', icon: '↻', title: 'Renewal Operations', text: 'Move domains through notified, approval, payment, and renewed workflow states.' },
    { n: '05', icon: '▤', title: 'Analytics & Reports', text: 'Interactive charts and filter-aware CSV exports for operational reporting.' },
    { n: '06', icon: '▣', title: 'Command Access', text: 'Super Admin, Agency Owner, and Staff access with server-enforced roles and a Ctrl+K command palette.' },
  ];
  steps = [
    { n: '01', title: 'Register assets', text: 'Add clients and domains into a structured registry with registrar and expiration context.' },
    { n: '02', title: 'Scan and observe', text: 'Run live monitoring to review registry-verified status, check history, failures, and confidence.' },
    { n: '03', title: 'Coordinate renewals', text: 'Track notifications, approvals, payment, and completion with clear operational history.' },
    { n: '04', title: 'Report and export', text: 'Use analytics views and CSV export to communicate portfolio risk and actions.' },
  ];
  statCards = signal<{ label: string; value: string | number }[]>([
    { label: 'ROLE LEVELS', value: '3' }, { label: 'ALERT WINDOWS', value: '30/7' }, { label: 'RENEWAL STAGES', value: '5' }, { label: 'EXPIRY SOURCE', value: 'RDAP' },
  ]);
  private timers: any[] = []; private raf = 0;

  ngAfterViewInit() { this.startTerminal(); this.startMatrix(); }
  ngOnDestroy() { this.timers.forEach(t => clearTimeout(t)); if (this.raf) cancelAnimationFrame(this.raf); }

  private startTerminal() {
    // Exact spirit/messages requested by spec
    const messages: Array<[string, 'sys' | 'info' | 'warn']> = [
      ['[SYS] INITIALIZING DOMAINGUARD...', 'sys'],
      ['[SCAN] QUERYING AUTHORITATIVE RDAP REGISTRY...', 'info'],
      ['[INFO] DOMAIN: example.com', 'info'],
      ['[INFO] STATUS: ACTIVE', 'info'],
      ['[WARN] EXPIRATION WINDOW: 30 DAYS', 'warn'],
      ['[SYS] MONITORING ACTIVE', 'sys'],
      ['[SCAN] PERSISTING VERIFIED CHECK RESULT', 'info'],
      ['[INFO] EXPIRY SOURCE: RDAP (VERIFIED)', 'info'],
      ['[WARN] CLIENT NOTIFICATION RECOMMENDED', 'warn'],
      ['[SYS] COMMAND CENTER READY', 'sys'],
    ];
    let i = 0, id = 0;
    const push = () => {
      const [text, kind] = messages[i % messages.length]; i++;
      this.terminalLines.update(lines => [...lines.slice(-8), { id: ++id, text, kind }]);
      this.timers.push(setTimeout(push, 1100 + Math.random() * 900));
    };
    push();
  }

  private startMatrix() {
    const canvas = this.canvasRef?.nativeElement; if (!canvas) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const resize = () => { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; };
    resize();
    const chars = '01DOMAINGUARDEXPIRYSCAN[]{}<>/\\$#'.split('');
    const fontSize = 14; let cols = Math.max(1, Math.floor(canvas.width / fontSize)); let drops = Array(cols).fill(1).map(() => Math.random() * 20);
    const draw = () => {
      if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) { resize(); cols = Math.max(1, Math.floor(canvas.width / fontSize)); drops = Array(cols).fill(1); }
      ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(94,234,212,0.55)'; ctx.font = fontSize + 'px JetBrains Mono, monospace';
      for (let i = 0; i < drops.length; i++) {
        ctx.fillText(chars[(Math.random() * chars.length) | 0], i * fontSize, drops[i] * fontSize);
        if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) drops[i] = 0;
        drops[i]++;
      }
      this.raf = requestAnimationFrame(draw);
    };
    this.raf = requestAnimationFrame(draw);
  }
}
