import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { DataService } from '../../core/data.service';
import type {
  ApiIntelligenceCandidate,
  ApiIntelligenceScan,
  ApiMeta,
} from '../../core/api.types';
import { AdminIntelligenceReportPageComponent } from './admin-intelligence-report';

const scan: ApiIntelligenceScan = {
  id: 'scan-1',
  workspaceId: 'ws-1',
  userId: 'user-1',
  domain: 'example.com',
  status: 'completed',
  progress: { total: 3, completed: 3, rdapCompleted: 3, tlsCompleted: 1 },
  counts: { candidates: 1, registered: 1, unregistered: 0, highRisk: 1, suspicious: 1, unknown: 0 },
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

const candidate: ApiIntelligenceCandidate = {
  id: 'candidate-1',
  workspaceId: 'ws-1',
  scanId: 'scan-1',
  domain: 'ex4mple.com',
  unicodeDomain: 'ex4mple.com',
  similarityScore: 88,
  similarityBand: 'High',
  detectionReasons: ['Character substitution: a -> 4'],
  techniques: ['substitution'],
  registrationStatus: 'Registered',
  registrar: 'Example Registrar',
  creationDate: '2019-08-13T04:00:00.000Z',
  expirationDate: '2027-08-13T04:00:00.000Z',
  daysRemaining: 250,
  rdap: {
    status: 'Registered',
    errorCode: '',
    message: 'RDAP lookup confirmed the domain is registered.',
    checkedAt: '2026-12-03T07:00:00.000Z',
    httpStatus: 200,
    rdapUrl: 'https://rdap.example/domain/ex4mple.com',
    rdapStatuses: ['active'],
  },
  tls: {
    status: 'Valid',
    expirationDate: '2027-01-01T00:00:00.000Z',
    daysRemaining: 29,
    issuer: 'Example CA',
    checkedAt: '2026-12-03T07:00:00.000Z',
    errorCode: '',
    message: 'Certificate is valid.',
    authorized: true,
    validFrom: '2026-01-01T00:00:00.000Z',
  },
  risk: {
    level: 'Medium',
    score: 62,
    reasons: ['High name similarity to the original domain'],
    evidence: ['Similarity score 88/100.'],
    classification: 'Registered',
  },
  lastCheckedAt: '2026-12-03T07:00:02.000Z',
  createdAt: '2026-12-03T07:00:00.000Z',
  updatedAt: '2026-12-03T07:00:02.000Z',
};

const meta: ApiMeta = {
  total: 1,
  page: 1,
  limit: 25,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

describe('AdminIntelligenceReportPageComponent', () => {
  let data: {
    getAdminIntelligenceScan: ReturnType<typeof vi.fn>;
    getAdminIntelligenceCandidates: ReturnType<typeof vi.fn>;
    agencyById: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    data = {
      getAdminIntelligenceScan: vi.fn().mockResolvedValue(scan),
      getAdminIntelligenceCandidates: vi.fn().mockResolvedValue({ candidates: [candidate], meta }),
      agencyById: vi.fn().mockReturnValue({ id: 'ws-1', name: 'Northstar Agency' }),
    };

    await TestBed.configureTestingModule({
      imports: [AdminIntelligenceReportPageComponent],
      providers: [
        provideRouter([]),
        { provide: DataService, useValue: data },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'scan-1' } } },
        },
      ],
    }).compileComponents();
  });

  it('loads the scan and its candidate evidence', async () => {
    const fixture = TestBed.createComponent(AdminIntelligenceReportPageComponent);
    const component = fixture.componentInstance;

    await component.load();

    expect(data.getAdminIntelligenceScan).toHaveBeenCalledWith('scan-1');
    expect(data.getAdminIntelligenceCandidates).toHaveBeenCalledWith(
      'scan-1',
      expect.objectContaining({ page: 1, limit: 25 }),
    );
    expect(component.scan()?.domain).toBe('example.com');
    expect(component.candidates()).toHaveLength(1);
    expect(component.reasonSummary(candidate)).toContain('substitution');
    expect(component.workspace('ws-1')).toBe('Northstar Agency');
  });

  it('forwards candidate filters to the admin candidates endpoint', async () => {
    const fixture = TestBed.createComponent(AdminIntelligenceReportPageComponent);
    const component = fixture.componentInstance;

    await component.setFilter('registered');

    expect(data.getAdminIntelligenceCandidates).toHaveBeenLastCalledWith(
      'scan-1',
      expect.objectContaining({ filter: 'registered', page: 1 }),
    );
  });
});
