import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { DataService } from '../../core/data.service';
import type {
  ApiIntelligenceCandidate,
  ApiIntelligenceScan,
  ApiPublicDomainLookup,
} from '../../core/api.types';
import { PublicToolsComponent } from './public-tools';

const lookup: ApiPublicDomainLookup = {
  domain: 'example.com',
  unicodeDomain: 'example.com',
  registrationStatus: 'Registered',
  verificationStatus: 'Verified with RDAP',
  verified: true,
  registrar: 'Example Registrar',
  creationDate: '2019-08-13T04:00:00.000Z',
  expirationDate: '2027-08-13T04:00:00.000Z',
  daysRemaining: 250,
  domainStatuses: ['active'],
  rdapStatus: 'Registered',
  rdapMessage: 'RDAP lookup confirmed the domain is registered.',
  checkedAt: '2026-12-03T07:00:00.000Z',
  rdapUrl: 'https://rdap.example/domain/example.com',
  source: 'RDAP',
};

const scan: ApiIntelligenceScan = {
  id: 'public-scan-1',
  workspaceId: '',
  userId: '',
  domain: 'example.com',
  status: 'completed',
  progress: { total: 2, completed: 2, rdapCompleted: 2, tlsCompleted: 1 },
  counts: { candidates: 1, registered: 1, unregistered: 0, highRisk: 0, suspicious: 0, unknown: 0 },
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
  options: { maxCandidates: 12, includeTls: true },
  error: '',
  startedAt: '2026-12-03T07:00:00.000Z',
  completedAt: '2026-12-03T07:00:02.000Z',
  lastCheckedAt: '2026-12-03T07:00:02.000Z',
  createdAt: '2026-12-03T07:00:00.000Z',
  updatedAt: '2026-12-03T07:00:02.000Z',
};

const candidate: ApiIntelligenceCandidate = {
  id: 'ex4mple.com',
  workspaceId: '',
  scanId: 'public-scan-1',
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
    reasons: ['High name similarity to the original domain', 'The candidate domain is registered'],
    evidence: ['Similarity score 88/100.', 'RDAP confirms the candidate is registered.'],
    classification: 'Registered',
  },
  lastCheckedAt: '2026-12-03T07:00:02.000Z',
  createdAt: '2026-12-03T07:00:00.000Z',
  updatedAt: '2026-12-03T07:00:02.000Z',
};

describe('PublicToolsComponent', () => {
  let data: {
    publicDomainLookup: ReturnType<typeof vi.fn>;
    startPublicIntelligenceScan: ReturnType<typeof vi.fn>;
    getPublicIntelligenceScan: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    data = {
      publicDomainLookup: vi.fn().mockResolvedValue(lookup),
      startPublicIntelligenceScan: vi.fn().mockResolvedValue(scan),
      getPublicIntelligenceScan: vi.fn().mockResolvedValue({ scan, candidates: [candidate] }),
    };

    await TestBed.configureTestingModule({
      imports: [PublicToolsComponent],
      providers: [provideRouter([]), { provide: DataService, useValue: data }],
    }).compileComponents();
  });

  it('looks up live RDAP facts for a pasted URL', async () => {
    const fixture = TestBed.createComponent(PublicToolsComponent);
    const component = fixture.componentInstance;
    component.searchDomain.set('https://Example.com/path');

    await component.submitLookup();

    expect(data.publicDomainLookup).toHaveBeenCalledWith('example.com');
    expect(component.lookup()?.registrar).toBe('Example Registrar');
    expect(component.searchError()).toBe('');
  });

  it('rejects invalid search input without calling the API', async () => {
    const fixture = TestBed.createComponent(PublicToolsComponent);
    const component = fixture.componentInstance;
    component.searchDomain.set('192.168.1.1');

    await component.submitLookup();

    expect(data.publicDomainLookup).not.toHaveBeenCalled();
    expect(component.searchError()).toContain('valid domain');
  });

  it('runs a public lookalike scan and loads its evidence', async () => {
    const fixture = TestBed.createComponent(PublicToolsComponent);
    const component = fixture.componentInstance;
    component.scanDomain.set('https://example.com/');
    component.includeTls.set(false);

    await component.submitScan();

    expect(data.startPublicIntelligenceScan).toHaveBeenCalledWith('example.com', {
      includeTls: false,
    });
    expect(data.getPublicIntelligenceScan).toHaveBeenCalledWith('public-scan-1');
    expect(component.scan()?.status).toBe('completed');
    expect(component.candidates()).toHaveLength(1);
    expect(component.candidates()[0].risk.level).toBe('Medium');
  });

  it('surfaces scan errors and keeps results empty', async () => {
    data.startPublicIntelligenceScan.mockRejectedValueOnce(new Error('Too many public scans'));
    const fixture = TestBed.createComponent(PublicToolsComponent);
    const component = fixture.componentInstance;
    component.scanDomain.set('example.com');

    await component.submitScan();

    expect(component.scanError()).toBe('Too many public scans');
    expect(component.scan()).toBeNull();
    expect(component.candidates()).toEqual([]);
  });
});
