import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth.guard';
import { PublicLayoutComponent } from './components/public-layout/public-layout';
import { AuthLayoutComponent } from './components/auth-layout/auth-layout';
import { AppShellComponent } from './components/app-shell/app-shell';
import { AdminShellComponent } from './components/admin-shell/admin-shell';

export const routes: Routes = [
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', loadComponent: () => import('./pages/landing/landing').then(m => m.LandingPageComponent) },
      { path: 'share/:token', loadComponent: () => import('./pages/client-share/client-share').then(m => m.ClientSharePageComponent) },
    ]
  },
  {
    path: 'auth',
    component: AuthLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'login' },
      { path: 'login', loadComponent: () => import('./pages/login/login').then(m => m.LoginPageComponent) },
      { path: 'register', loadComponent: () => import('./pages/register/register').then(m => m.RegisterPageComponent) },
      { path: 'forgot-password', loadComponent: () => import('./pages/forgot-password/forgot-password').then(m => m.ForgotPasswordPageComponent) },
    ]
  },
  {
    path: 'app',
    component: AppShellComponent,
    canActivate: [authGuard, roleGuard(['agency_owner', 'staff'])],
    children: [
      { path: '', loadComponent: () => import('./pages/overview/overview').then(m => m.OverviewPageComponent) },
      { path: 'clients', loadComponent: () => import('./pages/clients/clients').then(m => m.ClientsPageComponent) },
      { path: 'intelligence', loadComponent: () => import('./pages/intelligence/intelligence').then(m => m.IntelligencePageComponent) },
      { path: 'domains', loadComponent: () => import('./pages/domains/domains').then(m => m.DomainsPageComponent) },
      { path: 'domains/:id', loadComponent: () => import('./pages/domain-detail/domain-detail').then(m => m.DomainDetailPageComponent) },
      { path: 'monitoring', loadComponent: () => import('./pages/monitoring/monitoring').then(m => m.MonitoringPageComponent) },
      { path: 'renewals', loadComponent: () => import('./pages/renewals/renewals').then(m => m.RenewalsPageComponent) },
      { path: 'notifications', loadComponent: () => import('./pages/notifications/notifications').then(m => m.NotificationsPageComponent) },
      { path: 'reports', loadComponent: () => import('./pages/reports/reports').then(m => m.ReportsPageComponent) },
      { path: 'audit-log', loadComponent: () => import('./pages/audit-log/audit-log').then(m => m.AuditLogPageComponent) },
      { path: 'team', canActivate: [roleGuard(['agency_owner'])], loadComponent: () => import('./pages/team/team').then(m => m.TeamPageComponent) },
      { path: 'settings', loadComponent: () => import('./pages/settings/settings').then(m => m.SettingsPageComponent) },
    ]
  },
  {
    path: 'admin',
    component: AdminShellComponent,
    canActivate: [authGuard, roleGuard(['super_admin'])],
    children: [
      { path: '', loadComponent: () => import('./pages/admin-overview/admin-overview').then(m => m.AdminOverviewPageComponent) },
      { path: 'agencies', loadComponent: () => import('./pages/admin-agencies/admin-agencies').then(m => m.AdminAgenciesPageComponent) },
      { path: 'users', loadComponent: () => import('./pages/admin-users/admin-users').then(m => m.AdminUsersPageComponent) },
      { path: 'intelligence', loadComponent: () => import('./pages/admin-intelligence/admin-intelligence').then(m => m.AdminIntelligencePageComponent) },
      { path: 'intelligence/:id', loadComponent: () => import('./pages/admin-intelligence-report/admin-intelligence-report').then(m => m.AdminIntelligenceReportPageComponent) },
      { path: 'system-monitoring', loadComponent: () => import('./pages/admin-system-monitoring/admin-system-monitoring').then(m => m.AdminSystemMonitoringPageComponent) },
      { path: 'reports', loadComponent: () => import('./pages/admin-reports/admin-reports').then(m => m.AdminReportsPageComponent) },
      { path: 'audit-log', loadComponent: () => import('./pages/audit-log/audit-log').then(m => m.AuditLogPageComponent) },
      { path: 'settings', loadComponent: () => import('./pages/admin-settings/admin-settings').then(m => m.AdminSettingsPageComponent) },
    ]
  },
  { path: '**', redirectTo: '' }
];
