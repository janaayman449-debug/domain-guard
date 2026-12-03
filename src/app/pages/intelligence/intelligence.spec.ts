import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { ToastService } from '../../core/toast.service';
import type { ApiIntelligenceCandidate, ApiIntelligenceScan } from '../../core/api.types';
import { IntelligenceSearchComponent } from '../../components/intelligence-search/intelligence-search';
import { IntelligencePageComponent } from './intelligence';

const scan: ApiIntelligenceScan = {
  id: 'scan-1',
  workspaceId: 'ws-1',
  userId: 'user-1',
  domain: 'example.com',
  status: 'completed',
  progress: { total: 3, completed: 3, rdapCompleted: 3, tlsCompleted: 1 },
  counts: { candidates: 2, registered: 1, unregistered: 1, highRisk: 0, suspicious: 0, unknown: 0 },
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
  options: { maxCandidates: 2, includeTls: true },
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
    reasons: ['High name similarity to the original domain', 'The candidate domain is registered'],
    evidence: ['Similarity score 88/100.', 'RDAP confirms the candidate is registered.'],
    classification: 'Registered',
  },
  lastCheckedAt: '2026-12-03T07:00:02.000Z',
  createdAt: '2026-12-03T07:00:00.000Z',
  updatedAt: '2026-12-03T07:00:02.000Z',
};

describe('IntelligenceSearchComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [IntelligenceSearchComponent],
    }).compileComponents();
  });

  it('normalizes a pasted URL and emits the domain', () => {
    const fixture = TestBed.createComponent(IntelligenceSearchComponent);
    const component = fixture.componentInstance;
    const emitted: string[] = [];
    component.scan.subscribe((value) => emitted.push(value));

    component.domain.set('https://Example.com/path?q=1');
    component.submit();

    expect(emitted).toEqual(['example.com']);
    expect(component.error()).toBe('');
  });

  it('converts IDN input to Punycode before emitting', () => {
    const fixture = TestBed.createComponent(IntelligenceSearchComponent);
    const component = fixture.componentInstance;
    const emitted: string[] = [];
    component.scan.subscribe((value) => emitted.push(value));

    component.domain.set(`m${String.fromCodePoint(0x00fc)}nich.com`);
    component.submit();

    expect(emitted).toEqual(['xn--mnich-kva.com']);
  });

  it('rejects empty and invalid input without emitting', () => {
    const fixture = TestBed.createComponent(IntelligenceSearchComponent);
    const component = fixture.componentInstance;
    const emitted: string[] = [];
    component.scan.subscribe((value) => emitted.push(value));

    component.submit();
    expect(component.error()).toContain('Enter a domain');

    component.domain.set('192.168.1.1');
    component.submit();
    expect(component.error()).toContain('valid domain');
    expect(emitted).toEqual([]);
  });
});

describe('IntelligencePageComponent', () => {
  let data: {
    startIntelligenceScan: ReturnType<typeof vi.fn>;
    listIntelligenceScans: ReturnType<typeof vi.fn>;
    getIntelligenceScan: ReturnType<typeof vi.fn>;
    getIntelligenceCandidates: ReturnType<typeof vi.fn>;
    rescanIntelligenceScan: ReturnType<typeof vi.fn>;
  };
  let toast: { success: ReturnType<typeof vi.fn>; info: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    data = {
      startIntelligenceScan: vi.fn().mockResolvedValue({ scan, duplicate: false }),
      listIntelligenceScans: vi.fn().mockResolvedValue({
        scans: [scan],
        meta: { total: 1, page: 1, limit: 8, pages: 1, hasNextPage: false, hasPreviousPage: false },
      }),
      getIntelligenceScan: vi.fn().mockResolvedValue(scan),
      getIntelligenceCandidates: vi.fn().mockResolvedValue({
        candidates: [candidate],
        meta: { total: 1, page: 1, limit: 25, pages: 1, hasNextPage: false, hasPreviousPage: false },
      }),
      rescanIntelligenceScan: vi.fn().mockResolvedValue({ scan, duplicate: false }),
    };
    toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [IntelligencePageComponent],
      providers: [
        provideRouter([]),
        { provide: DataService, useValue: data },
        { provide: AuthService, useValue: { user: () => ({ workspaceId: 'ws-1' }) } },
        { provide: ToastService, useValue: toast },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: () => null } }, queryParamMap: of({ get: () => null }) },
        },
      ],
    }).compileComponents();
  });

  it('starts a scan, loads history and renders candidate evidence', async () => {
    const fixture = TestBed.createComponent(IntelligencePageComponent);
    const component = fixture.componentInstance;
    await component.startScan('example.com');
    fixture.detectChanges();

    expect(data.startIntelligenceScan).toHaveBeenCalledWith('example.com', { includeTls: true });
    expect(component.scan()?.id).toBe('scan-1');
    expect(component.candidates()).toHaveLength(1);
    expect(component.progressPct()).toBe(100);
    expect(component.riskClass(candidate.risk.level)).toContain('risk-medium');

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('ex4mple.com');
    expect(compiled.textContent).toContain('Structured evidence');
    expect(compiled.textContent).toContain('Example Registrar');
  });

  it('sends the selected candidate filter to the API', async () => {
    const fixture = TestBed.createComponent(IntelligencePageComponent);
    const component = fixture.componentInstance;
    component.scan.set(scan);
    component.setFilter('registered');
    await fixture.whenStable();

    expect(data.getIntelligenceCandidates).toHaveBeenLastCalledWith(
      'scan-1',
      expect.objectContaining({ filter: 'registered', page: 1, limit: 25 }),
    );
  });

  it('reports running state and progress while a scan is in flight', () => {
    const fixture = TestBed.createComponent(IntelligencePageComponent);
    const component = fixture.componentInstance;
    component.scan.set({
      ...scan,
      status: 'running',
      progress: { total: 4, completed: 2, rdapCompleted: 1, tlsCompleted: 0 },
    });

    expect(component.isRunning()).toBe(true);
    expect(component.progressPct()).toBe(50);
  });

  it('loads scan history from the API for the workspace', async () => {
    const fixture = TestBed.createComponent(IntelligencePageComponent);
    const component = fixture.componentInstance;
    await component.loadHistory();

    expect(data.listIntelligenceScans).toHaveBeenCalledWith({ limit: 8 });
    expect(component.history()).toHaveLength(1);
    expect(component.history()[0].id).toBe('scan-1');
    expect(component.historyLoading()).toBe(false);
  });
});
