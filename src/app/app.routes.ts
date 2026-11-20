import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth.guard';
import { PublicLayoutComponent } from './layouts/public-layout';
import { AuthLayoutComponent } from './layouts/auth-layout';
import { AppShellComponent } from './layouts/app-shell';
import { AdminShellComponent } from './layouts/admin-shell';

export const routes: Routes = [
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', loadComponent: () => import('./features/landing/landing-page').then(m => m.LandingPageComponent) },
    ]
  },
  {
    path: 'auth',
    component: AuthLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'login' },
      { path: 'login', loadComponent: () => import('./features/auth/login-page').then(m => m.LoginPageComponent) },
      { path: 'register', loadComponent: () => import('./features/auth/register-page').then(m => m.RegisterPageComponent) },
      { path: 'forgot-password', loadComponent: () => import('./features/auth/forgot-password-page').then(m => m.ForgotPasswordPageComponent) },
    ]
  },
  {
    path: 'app',
    component: AppShellComponent,
    canActivate: [authGuard, roleGuard(['agency_owner', 'staff'])],
    children: [
      { path: '', loadComponent: () => import('./features/agency/overview-page').then(m => m.OverviewPageComponent) },
      { path: 'clients', loadComponent: () => import('./features/agency/clients-page').then(m => m.ClientsPageComponent) },
      { path: 'domains', loadComponent: () => import('./features/agency/domains-page').then(m => m.DomainsPageComponent) },
      { path: 'domains/:id', loadComponent: () => import('./features/agency/domain-detail-page').then(m => m.DomainDetailPageComponent) },
      { path: 'monitoring', loadComponent: () => import('./features/agency/monitoring-page').then(m => m.MonitoringPageComponent) },
      { path: 'renewals', loadComponent: () => import('./features/agency/renewals-page').then(m => m.RenewalsPageComponent) },
      { path: 'notifications', loadComponent: () => import('./features/agency/notifications-page').then(m => m.NotificationsPageComponent) },
      { path: 'reports', loadComponent: () => import('./features/agency/reports-page').then(m => m.ReportsPageComponent) },
      { path: 'team', canActivate: [roleGuard(['agency_owner'])], loadComponent: () => import('./features/agency/team-page').then(m => m.TeamPageComponent) },
      { path: 'settings', loadComponent: () => import('./features/agency/settings-page').then(m => m.SettingsPageComponent) },
    ]
  },
  {
    path: 'admin',
    component: AdminShellComponent,
    canActivate: [authGuard, roleGuard(['super_admin'])],
    children: [
      { path: '', loadComponent: () => import('./features/admin/overview-page').then(m => m.AdminOverviewPageComponent) },
      { path: 'agencies', loadComponent: () => import('./features/admin/agencies-page').then(m => m.AdminAgenciesPageComponent) },
      { path: 'users', loadComponent: () => import('./features/admin/users-page').then(m => m.AdminUsersPageComponent) },
      { path: 'system-monitoring', loadComponent: () => import('./features/admin/system-monitoring-page').then(m => m.AdminSystemMonitoringPageComponent) },
      { path: 'reports', loadComponent: () => import('./features/admin/reports-page').then(m => m.AdminReportsPageComponent) },
      { path: 'settings', loadComponent: () => import('./features/admin/settings-page').then(m => m.AdminSettingsPageComponent) },
    ]
  },
  { path: '**', redirectTo: '' }
];
