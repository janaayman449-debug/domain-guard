import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PublicToolsComponent } from '../../components/public-tools/public-tools';

@Component({
  standalone: true,
  imports: [RouterLink, PublicToolsComponent],
  templateUrl: './landing.html',
  styleUrl: './landing.css'
})
export class LandingPageComponent {
  year = new Date().getFullYear();

  features = [
    {
      n: '01',
      icon: 'M22 12h-4l-3 9L9 3l-3 9H2',
      title: 'Live RDAP monitoring',
      text: 'Registry-authoritative expiry checks with persisted history, confidence tracking, and explicit failure states.'
    },
    {
      n: '02',
      icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
      title: 'TLS intelligence',
      text: 'Real TLS handshakes surface certificate trust and expiry before a browser warning becomes your problem.'
    },
    {
      n: '03',
      icon: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
      title: 'Early-warning alerts',
      text: 'In-app alerts for 30-day, 7-day, expired, and monitoring failures, plus email and WhatsApp delivery when those channels are configured.'
    },
    {
      n: '04',
      icon: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
      title: 'Renewal operations',
      text: 'Move every domain through notified, approval, payment, and renewed stages with a full operational record.'
    },
    {
      n: '05',
      icon: 'M12 20V10M18 20V4M6 20v-4',
      title: 'Portfolio analytics',
      text: 'Filter-aware reports and CSV exports turn domain health into decisions your team can act on.'
    },
    {
      n: '06',
      icon: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
      title: 'Client-ready sharing',
      text: 'Create expiring, revocable share links that expose only the client-safe view of their domain portfolio.'
    },
  ];

  steps = [
    {
      n: '01',
      title: 'Bring your portfolio in',
      text: 'Register clients and domains, or import the entire book from a CSV in seconds.'
    },
    {
      n: '02',
      title: 'Let the signals run',
      text: 'Live RDAP and TLS checks persist verified status, history, and failures on a schedule.'
    },
    {
      n: '03',
      title: 'Act before expiry',
      text: 'Send alerts to your workspace team, move renewals through approval, and close the loop.'
    },
    {
      n: '04',
      title: 'Share the proof',
      text: 'Give clients a secure portal and export audit-ready reports whenever they ask.'
    },
  ];

  statCards = [
    { value: 'RDAP', label: 'Authoritative source', text: 'Expiry dates from live registry checks, never guessed.' },
    { value: 'TLS', label: 'Handshake verified', text: 'Certificate trust and expiry surfaced in the same view.' },
    { value: '30d/7d', label: 'Alert windows', text: 'Early warning before a renewal risk becomes downtime.' },
    { value: 'RBAC', label: 'Workspace isolation', text: 'Tenant-scoped access enforced by the API on every request.' },
  ];

  previewDomains = [
    { name: 'northstar.studio', expiry: '214 days left', status: 'Healthy', statusClass: 'ok', tls: 'TLS valid', tlsClass: 'ok' },
    { name: 'checkout.northstar.studio', expiry: '18 days left', status: 'Expiring', statusClass: 'warn', tls: 'TLS valid', tlsClass: 'ok' },
    { name: 'legacy-portal.io', expiry: '2 days overdue', status: 'Expired', statusClass: 'danger', tls: 'TLS expired', tlsClass: 'danger' },
  ];
}
