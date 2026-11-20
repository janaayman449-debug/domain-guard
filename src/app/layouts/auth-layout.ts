import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'dg-auth-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
  <div class="auth-shell">
    <div class="auth-bg" aria-hidden="true">
      <div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>
      <div class="auth-grid"></div>
    </div>
    <div class="auth-frame">
      <aside class="auth-story">
        <a class="brand" routerLink="/">
          <span class="brand-mark"><span class="brand-core"></span></span>
          <span class="brand-text display">Domain<span class="neon-text">Guard</span></span>
        </a>
        <div class="story-copy">
          <div class="eyebrow mono"><span class="pulse-dot"></span> SECURE WORKSPACE ACCESS</div>
          <h1 class="display">Every domain.<br><span class="gradient">Without blind spots.</span></h1>
          <p>Registry truth, renewal operations, and expiry intelligence in one orchestrated command deck.</p>
        </div>
        <div class="story-metrics">
          <div><strong class="display">RDAP</strong><span>Live registry truth</span></div>
          <div><strong class="display">30/7</strong><span>Alert windows</span></div>
          <div><strong class="display">JWT</strong><span>Workspace isolation</span></div>
        </div>
        <div class="story-foot mono"><span class="sys-online">All systems operational</span><span>MONGODB / RDAP / JWT</span></div>
      </aside>

      <section class="auth-panel">
        <a class="brand mobile-brand" routerLink="/">
          <span class="brand-mark"><span class="brand-core"></span></span>
          <span class="brand-text display">Domain<span class="neon-text">Guard</span></span>
        </a>
        <div class="auth-card"><router-outlet /></div>
        <p class="muted hint mono">[SECURE] JWT authentication, live RDAP checks, and MongoDB persistence. Email delivery requires SMTP configuration.</p>
      </section>
    </div>
  </div>`,
  styles: [`
    .auth-shell{min-height:100dvh;display:grid;place-items:center;padding:clamp(1rem,2.5vw,2rem);position:relative;overflow:hidden;background:radial-gradient(1000px 700px at 10% 0,rgba(124,92,255,.18),transparent 60%),radial-gradient(900px 600px at 100% 100%,rgba(56,189,248,.12),transparent 60%),#05060d}
    .auth-bg{position:absolute;inset:0;pointer-events:none;overflow:hidden}
    .orb{position:absolute;border-radius:50%;filter:blur(70px);opacity:.5;animation:dg-drift-a 22s ease-in-out infinite alternate}
    .orb.o1{width:520px;height:520px;top:-220px;left:-140px;background:rgba(124,92,255,.32)}
    .orb.o2{width:440px;height:440px;right:-120px;top:20%;background:rgba(56,189,248,.2);animation-name:dg-drift-b;animation-duration:28s}
    .orb.o3{width:380px;height:380px;left:25%;bottom:-200px;background:rgba(94,234,212,.15);animation-duration:32s}
    .auth-grid{position:absolute;inset:0;background:linear-gradient(rgba(148,163,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(148,163,255,.04) 1px,transparent 1px);background-size:58px 58px;mask-image:radial-gradient(ellipse 80% 75% at 50% 40%,#000 15%,transparent 85%)}
    .auth-frame{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(370px,470px);gap:clamp(2rem,6vw,6rem);align-items:center;width:min(1240px,100%);padding:clamp(1.5rem,4vw,3.5rem);border:1px solid var(--border);border-radius:32px;background:linear-gradient(145deg,rgba(18,23,45,.7),rgba(5,7,17,.82));box-shadow:0 40px 120px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.05);backdrop-filter:blur(24px);overflow:hidden}
    .auth-frame::before{content:'';position:absolute;left:14%;right:14%;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(94,234,212,.7),rgba(192,132,252,.75),transparent)}
    .auth-story{display:flex;flex-direction:column;gap:clamp(1.4rem,3vw,2.6rem);min-width:0;padding:.4rem 0}
    .brand{display:flex;align-items:center;gap:.72rem;color:var(--text);width:fit-content}
    .brand-mark{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;position:relative;background:linear-gradient(145deg,rgba(94,234,212,.23),rgba(124,92,255,.25));border:1px solid rgba(148,163,255,.3);box-shadow:0 0 28px rgba(94,234,212,.12),inset 0 1px 0 rgba(255,255,255,.16)}
    .brand-mark::before{content:'';position:absolute;inset:5px;border:1px solid rgba(255,255,255,.15);border-radius:9px}
    .brand-core{width:9px;height:9px;border-radius:50%;background:var(--neon);box-shadow:0 0 14px var(--neon),0 0 28px rgba(94,234,212,.5);animation:dg-pulse 2.4s infinite}
    .brand-text{font-size:1.06rem;letter-spacing:-.02em;text-transform:none}
    .story-copy{max-width:560px}
    .eyebrow{display:inline-flex;align-items:center;gap:.55rem;padding:.42rem .7rem;border-radius:999px;border:1px solid rgba(94,234,212,.16);background:rgba(94,234,212,.06);color:#8bf5e6;font-size:.64rem;letter-spacing:.1em}
    .pulse-dot{width:6px;height:6px;border-radius:50%;background:var(--neon);box-shadow:0 0 10px var(--neon);animation:dg-pulse 2s infinite}
    .story-copy h1{margin:1rem 0 .9rem;font-size:clamp(2.5rem,4.4vw,4.4rem);line-height:.94;letter-spacing:-.05em;text-transform:none;font-weight:800;color:#fff}
    .story-copy h1 .gradient{background:linear-gradient(100deg,#a78bfa 5%,#60a5fa 45%,#5eead4 95%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
    .story-copy p{margin:0;color:var(--text-muted);max-width:48ch;font-size:1.02rem;line-height:1.65}
    .story-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.65rem;max-width:500px}
    .story-metrics div{padding:.85rem .9rem;border-radius:16px;border:1px solid var(--border);background:linear-gradient(155deg,rgba(148,163,255,.07),rgba(148,163,255,.02))}
    .story-metrics strong{display:block;font-size:1.3rem;letter-spacing:-.03em;background:linear-gradient(100deg,#fff,#9df5e7);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
    .story-metrics span{display:block;color:var(--text-dim);font-size:.68rem;margin-top:.2rem}
    .story-foot{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;color:var(--text-dim);font-size:.62rem;letter-spacing:.06em;padding-top:.2rem}
    .auth-panel{min-width:0;display:flex;flex-direction:column;gap:1rem}
    .auth-card{position:relative;padding:clamp(1.2rem,2.2vw,1.9rem);border-radius:24px;border:1px solid var(--border-strong);background:linear-gradient(155deg,rgba(24,29,56,.93),rgba(8,11,24,.95));box-shadow:0 30px 80px rgba(0,0,0,.46),inset 0 1px 0 rgba(255,255,255,.06);overflow:hidden}
    .auth-card::before{content:'';position:absolute;left:12%;right:12%;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(94,234,212,.8),rgba(192,132,252,.8),transparent)}
    .auth-card::after{content:'';position:absolute;right:-70px;top:-90px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle,rgba(124,92,255,.16),transparent 68%);pointer-events:none}
    .hint{font-size:.66rem;text-align:center;margin:0;line-height:1.7;letter-spacing:.01em}
    .mobile-brand{display:none}
    @media (max-width: 900px){
      .auth-shell{padding:1rem}
      .auth-frame{grid-template-columns:1fr;width:min(520px,100%);padding:1.1rem;border-radius:26px;gap:1rem}
      .auth-story{display:none}
      .mobile-brand{display:flex;margin:.1rem 0 .2rem}
      .auth-card{background:linear-gradient(155deg,rgba(24,29,56,.75),rgba(8,11,24,.9));box-shadow:none}
      .hint{padding:0 .4rem}
    }
    @media (max-width: 480px){
      .auth-frame{padding:.75rem;border-radius:22px}
      .auth-card{padding:1rem;border-radius:18px}
    }
  `]
})
export class AuthLayoutComponent {}
