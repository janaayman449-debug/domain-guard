import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { DataService } from '../../core/data.service';
import type { ApiIntelligenceScan, ApiMeta } from '../../core/api.types';
import { AdminIntelligencePageComponent } from './admin-intelligence';

const scan: ApiIntelligenceScan = {
  id: 'scan-1',
  workspaceId: 'ws-1',
  userId: 'user-1',
  domain: 'example.com',
  status: 'completed',
  progress: { total: 3, completed: 3, rdapCompleted: 3, tlsCompleted: 1 },
  counts: { candidates: 2, registered: 1, unregistered: 1, highRisk: 1, suspicious: 1, unknown: 0 },
  original: {
    domain: 'example.com',
    registrationStatus: 'Registered',
    registrar: 'Example Registrar',
    creationDate: '2019-08-13T04:00:00.000Z',
    expirationDate: '2027-08-13T04:00:00.000Z',
    daysRemaining: 250,
    rdapStatus: 'Registered',
    rdapCheckedAt: '2026-12-03T07:00:00.000Z',
    rdapMessage: 'RDAP lookup confirmed the domain is registered.',
    tlsStatus: 'Valid',
    tlsExpirationDate: '2027-01-01T00:00:00.000Z',
    tlsDaysRemaining: 29,
    tlsIssuer: 'Example CA',
    tlsCheckedAt: '2026-12-03T07:00:00.000Z',
    tlsMessage: 'Certificate is valid.',
    tlsErrorCode: '',
  },
  options: { maxCandidates: 8, includeTls: true },
  error: '',
  startedAt: '2026-12-03T07:00:00.000Z',
  completedAt: '2026-12-03T07:00:02.000Z',
  lastCheckedAt: '2026-12-03T07:00:02.000Z',
  createdAt: '2026-12-03T07:00:00.000Z',
  updatedAt: '2026-12-03T07:00:02.000Z',
};

const meta: ApiMeta = {
  total: 1,
  page: 1,
  limit: 20,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

describe('AdminIntelligencePageComponent', () => {
  let data: {
    listAdminIntelligenceScans: ReturnType<typeof vi.fn>;
    agencyById: ReturnType<typeof vi.fn>;
    agencies: () => Array<{ id: string; name: string }>;
  };

  beforeEach(async () => {
    data = {
      listAdminIntelligenceScans: vi.fn().mockResolvedValue({ scans: [scan], meta }),
      agencyById: vi.fn().mockReturnValue({ id: 'ws-1', name: 'Northstar Agency' }),
      agencies: () => [{ id: 'ws-1', name: 'Northstar Agency' }],
    };

    await TestBed.configureTestingModule({
      imports: [AdminIntelligencePageComponent],
      providers: [provideRouter([]), { provide: DataService, useValue: data }],
    }).compileComponents();
  });

  it('loads platform scans and resolves workspace names', async () => {
    const fixture = TestBed.createComponent(AdminIntelligencePageComponent);
    const component = fixture.componentInstance;

    await component.load();

    expect(data.listAdminIntelligenceScans).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 20 }),
    );
    expect(component.scans()).toHaveLength(1);
    expect(component.meta()?.total).toBe(1);
    expect(component.workspace('ws-1')).toBe('Northstar Agency');
  });

  it('forwards status, workspace and search filters to the admin API', async () => {
    const fixture = TestBed.createComponent(AdminIntelligencePageComponent);
    const component = fixture.componentInstance;
    component.status.set('completed');
    component.workspaceId.set('ws-1');
    component.q.set('example');

    await component.applyFilters();

    expect(data.listAdminIntelligenceScans).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'completed', workspaceId: 'ws-1', q: 'example', page: 1 }),
    );
  });

  it('surfaces an error and clears results when the request fails', async () => {
    data.listAdminIntelligenceScans.mockRejectedValueOnce(new Error('Forbidden'));
    const fixture = TestBed.createComponent(AdminIntelligencePageComponent);
    const component = fixture.componentInstance;

    await component.load();

    expect(component.error()).toBe('Forbidden');
    expect(component.scans()).toEqual([]);
    expect(component.loading()).toBe(false);
  });
});
