const crypto = require('node:crypto');
const config = require('../config/env');
const logger = require('../utils/logger');
const AppError = require('../utils/AppError');
const { normalizeDomain, generateCandidates } = require('./intelligence/detection.service');
const { verifyRdap } = require('./intelligence/rdap-verification.service');
const { verifyTls } = require('./intelligence/tls-verification.service');
const { assessRisk } = require('./intelligence/risk.service');
const { runPool } = require('./monitoring.service');

const FAILURE_REGISTRATION_STATUSES = ['Lookup Failed', 'Rate Limited'];

// Public scans are deliberately ephemeral: a random job id, an in-memory
// record and a short TTL. Nothing is written to a workspace or scan history.
const jobs = new Map();

function clamp(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function toBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return !['false', '0', 'no', 'off'].includes(String(value).toLowerCase());
}

function verificationLabel(status) {
  switch (status) {
    case 'Registered':
      return 'Verified with RDAP';
    case 'Unregistered':
      return 'Not registered (RDAP)';
    case 'Unsupported TLD':
      return 'RDAP unavailable for TLD';
    case 'Rate Limited':
      return 'Rate limited by RDAP';
    case 'Lookup Failed':
      return 'RDAP lookup failed';
    default:
      return 'Registration unknown';
  }
}

/**
 * Anonymous domain search. Reuses the existing RDAP verifier so registrar and
 * dates come from the authoritative registry response. Failures are reported
 * as failures and never replaced with invented data.
 */
async function lookupPublicDomain(input) {
  const normalized = normalizeDomain(input);
  const rdap = await verifyRdap(normalized.ascii, {
    timeoutMs: config.publicIntelligence.rdapTimeoutMs,
  });

  return {
    domain: normalized.ascii,
    unicodeDomain: normalized.unicode,
    registrationStatus: rdap.registrationStatus,
    verificationStatus: verificationLabel(rdap.registrationStatus),
    verified: rdap.registrationStatus === 'Registered',
    registrar: rdap.registrar || '',
    creationDate: rdap.creationDate || null,
    expirationDate: rdap.expirationDate || null,
    daysRemaining: rdap.daysRemaining ?? null,
    domainStatuses: Array.isArray(rdap.rdapStatuses) ? rdap.rdapStatuses : [],
    rdapStatus: rdap.errorCode || rdap.status || '',
    rdapMessage: rdap.message || '',
    checkedAt: rdap.checkedAt || null,
    rdapUrl: rdap.rdapUrl || '',
    source: 'RDAP',
  };
}

function unknownTls(message) {
  return {
    status: 'Unknown',
    expirationDate: null,
    daysRemaining: null,
    issuer: '',
    checkedAt: null,
    errorCode: '',
    message,
    authorized: false,
    validFrom: null,
  };
}

function emptyOriginal(domain) {
  return {
    domain,
    registrationStatus: 'Unknown',
    registrar: '',
    creationDate: null,
    expirationDate: null,
    daysRemaining: null,
    rdapStatus: '',
    rdapCheckedAt: null,
    rdapMessage: '',
    tlsStatus: 'Unknown',
    tlsExpirationDate: null,
    tlsDaysRemaining: null,
    tlsIssuer: '',
    tlsCheckedAt: null,
    tlsMessage: '',
    tlsErrorCode: '',
  };
}

function applyOriginalRdap(job, rdap) {
  job.original.registrationStatus = rdap.registrationStatus;
  job.original.registrar = rdap.registrar || '';
  job.original.creationDate = rdap.creationDate || null;
  job.original.expirationDate = rdap.expirationDate || null;
  job.original.daysRemaining = rdap.daysRemaining ?? null;
  job.original.rdapStatus = rdap.errorCode || rdap.status || '';
  job.original.rdapCheckedAt = rdap.checkedAt || new Date();
  job.original.rdapMessage = rdap.message || '';
}

function applyOriginalTls(job, tls) {
  job.original.tlsStatus = tls.status || 'Unknown';
  job.original.tlsExpirationDate = tls.expirationDate || null;
  job.original.tlsDaysRemaining = tls.daysRemaining ?? null;
  job.original.tlsIssuer = tls.issuer || '';
  job.original.tlsCheckedAt = tls.checkedAt || new Date();
  job.original.tlsMessage = tls.message || '';
  job.original.tlsErrorCode = tls.errorCode || '';
}

function applyCandidateRdap(candidate, rdap) {
  candidate.registrationStatus = rdap.registrationStatus;
  candidate.registrar = rdap.registrar || '';
  candidate.creationDate = rdap.creationDate || null;
  candidate.expirationDate = rdap.expirationDate || null;
  candidate.daysRemaining = rdap.daysRemaining ?? null;
  candidate.rdap = {
    status: rdap.registrationStatus,
    errorCode: rdap.errorCode || '',
    message: rdap.message || '',
    checkedAt: rdap.checkedAt || new Date(),
    httpStatus: rdap.httpStatus ?? null,
    rdapUrl: rdap.rdapUrl || '',
    rdapStatuses: Array.isArray(rdap.rdapStatuses) ? rdap.rdapStatuses : [],
  };
}

function applyCandidateTls(candidate, tls) {
  candidate.tls = {
    status: tls.status || 'Unknown',
    expirationDate: tls.expirationDate || null,
    daysRemaining: tls.daysRemaining ?? null,
    issuer: tls.issuer || '',
    checkedAt: tls.checkedAt || new Date(),
    errorCode: tls.errorCode || '',
    message: tls.message || '',
    authorized: Boolean(tls.authorized),
    validFrom: tls.validFrom || null,
  };
}

function riskInput(candidate) {
  return {
    similarityScore: candidate.similarityScore,
    techniques: candidate.techniques,
    registrationStatus: candidate.registrationStatus,
    tls: candidate.tls,
  };
}

function seedCandidate(job, generated, now) {
  return {
    id: generated.domain,
    workspaceId: '',
    scanId: job.id,
    domain: generated.domain,
    unicodeDomain: generated.unicodeDomain,
    similarityScore: generated.similarityScore,
    similarityBand: generated.similarityBand,
    detectionReasons: [...generated.detectionReasons],
    techniques: [...generated.techniques],
    registrationStatus: 'Unknown',
    registrar: '',
    creationDate: null,
    expirationDate: null,
    daysRemaining: null,
    rdap: {
      status: 'Unknown',
      errorCode: '',
      message: 'RDAP lookup pending.',
      checkedAt: null,
      httpStatus: null,
      rdapUrl: '',
      rdapStatuses: [],
    },
    tls: unknownTls(
      job.options.includeTls ? 'TLS check pending.' : 'TLS analysis was not requested for this scan.',
    ),
    risk: {
      level: 'Unknown',
      score: 0,
      reasons: ['Verification pending'],
      evidence: [],
      classification: 'Unknown',
    },
    lastCheckedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function countCandidates(candidates) {
  return {
    candidates: candidates.length,
    registered: candidates.filter((item) => item.registrationStatus === 'Registered').length,
    unregistered: candidates.filter((item) => item.registrationStatus === 'Unregistered').length,
    highRisk: candidates.filter((item) => item.risk?.level === 'High').length,
    suspicious: candidates.filter((item) => item.risk?.classification === 'Suspicious').length,
    unknown: candidates.filter(
      (item) => !['Registered', 'Unregistered'].includes(item.registrationStatus),
    ).length,
  };
}

async function processJob(job) {
  job.status = 'running';
  job.startedAt = job.startedAt || new Date();
  job.updatedAt = new Date();

  try {
    const rdapOptions = { timeoutMs: config.publicIntelligence.rdapTimeoutMs };
    const tlsOptions = {
      timeoutMs: config.publicIntelligence.tlsTimeoutMs,
      enabled: true,
    };

    const originalRdap = await verifyRdap(job.domain, rdapOptions);
    applyOriginalRdap(job, originalRdap);
    job.progress.rdapCompleted = 1;
    job.progress.completed = 1;

    if (job.options.includeTls) {
      try {
        applyOriginalTls(job, await verifyTls(job.domain, tlsOptions));
      } catch (error) {
        applyOriginalTls(job, unknownTls(error.message || 'TLS check failed.'));
      }
      job.progress.tlsCompleted = 1;
    }
    job.updatedAt = new Date();

    let lookupFailures = 0;
    await runPool(job.candidates, config.publicIntelligence.concurrency, async (candidate) => {
      let checkThrew = false;
      try {
        applyCandidateRdap(candidate, await verifyRdap(candidate.domain, rdapOptions));
      } catch (error) {
        lookupFailures += 1;
        checkThrew = true;
        applyCandidateRdap(candidate, {
          registrationStatus: 'Lookup Failed',
          errorCode: 'CANDIDATE_CHECK_FAILED',
          message: error.message || 'Candidate RDAP lookup failed.',
          checkedAt: new Date(),
        });
      }

      if (!checkThrew && FAILURE_REGISTRATION_STATUSES.includes(candidate.registrationStatus)) {
        lookupFailures += 1;
      }
      candidate.risk = assessRisk(riskInput(candidate), job.original);
      candidate.lastCheckedAt = new Date();
      candidate.updatedAt = candidate.lastCheckedAt;
      job.progress.rdapCompleted += 1;
      if (!job.options.includeTls || candidate.registrationStatus !== 'Registered') {
        job.progress.completed += 1;
      }
      job.updatedAt = new Date();
    });

    if (job.options.includeTls && config.publicIntelligence.tlsCheckLimit > 0) {
      const registered = job.candidates
        .filter((item) => item.registrationStatus === 'Registered')
        .sort((a, b) => b.similarityScore - a.similarityScore)
        .slice(0, config.publicIntelligence.tlsCheckLimit);

      await runPool(registered, config.publicIntelligence.tlsConcurrency, async (candidate) => {
        try {
          applyCandidateTls(candidate, await verifyTls(candidate.domain, tlsOptions));
        } catch (error) {
          applyCandidateTls(candidate, unknownTls(error.message || 'TLS check failed.'));
        }
        candidate.risk = assessRisk(riskInput(candidate), job.original);
        candidate.lastCheckedAt = new Date();
        candidate.updatedAt = candidate.lastCheckedAt;
        job.progress.tlsCompleted += 1;
        job.progress.completed += 1;
        job.updatedAt = new Date();
      });
    }

    job.counts = countCandidates(job.candidates);
    job.progress.total = job.candidates.length + 1;
    job.progress.completed = job.candidates.length + 1;
    job.progress.rdapCompleted = job.candidates.length + 1;
    job.progress.tlsCompleted = job.options.includeTls
      ? Math.min(
          job.candidates.filter((item) => item.registrationStatus === 'Registered').length,
          config.publicIntelligence.tlsCheckLimit,
        ) + 1
      : 0;

    const definitive = ['Registered', 'Unregistered'].includes(job.original.registrationStatus);
    job.status = lookupFailures > 0 || !definitive ? 'partial' : 'completed';
    job.completedAt = new Date();
    job.lastCheckedAt = new Date();
    job.updatedAt = job.lastCheckedAt;
  } catch (error) {
    job.status = 'failed';
    job.error = 'The scan could not be completed. No unverified result was fabricated.';
    job.completedAt = new Date();
    job.lastCheckedAt = new Date();
    job.updatedAt = job.lastCheckedAt;
    logger.error('Public intelligence scan failed', {
      jobId: job.id,
      domain: job.domain,
      error: error.message,
    });
  }

  job.expiresAt = Date.now() + config.publicIntelligence.jobTtlMs;
}

function pruneJobs() {  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.expiresAt && job.expiresAt <= now) jobs.delete(id);
  }
}

function activeJobs() {
  let active = 0;
  for (const job of jobs.values()) {
    if (job.status === 'queued' || job.status === 'running') active += 1;
  }
  return active;
}

function startPublicScan(payload = {}) {
  pruneJobs();
  if (activeJobs() >= config.publicIntelligence.maxActiveJobs) {
    throw new AppError(503, 'The public scanner is busy. Please retry in a minute.', {
      code: 'PUBLIC_SCANNER_BUSY',
    });
  }

  const original = normalizeDomain(payload.domain);
  const maxCandidates = clamp(
    payload.maxCandidates,
    1,
    config.publicIntelligence.maxCandidates,
    config.publicIntelligence.maxCandidates,
  );
  const includeTls = toBoolean(payload.includeTls, true);
  const generated = generateCandidates(original.ascii, { maxCandidates });
  const now = new Date();
  const jobId = crypto.randomUUID();
  const options = { maxCandidates, includeTls };
  const candidates = generated.candidates.map((candidate) =>
    seedCandidate({ id: jobId, options }, candidate, now),
  );
  const job = {
    id: jobId,
    workspaceId: '',
    userId: '',
    domain: generated.original.ascii,
    status: 'queued',
    progress: {
      total: generated.candidates.length + 1,
      completed: 0,
      rdapCompleted: 0,
      tlsCompleted: 0,
    },
    counts: {
      candidates: generated.candidates.length,
      registered: 0,
      unregistered: 0,
      highRisk: 0,
      suspicious: 0,
      unknown: generated.candidates.length,
    },
    original: emptyOriginal(generated.original.ascii),
    options,
    error: '',
    startedAt: null,
    completedAt: null,
    lastCheckedAt: null,
    createdAt: now,
    updatedAt: now,
    expiresAt: Date.now() + config.publicIntelligence.jobTtlMs,
    candidates,
  };
  jobs.set(job.id, job);

  logger.info('Public intelligence scan started', {
    jobId: job.id,
    domain: job.domain,
    candidates: job.candidates.length,
    includeTls,
  });
  processJob(job).catch((error) => {
    logger.error('Public intelligence background scan crashed', {
      jobId: job.id,
      error: error.message,
    });
  });

  return scanDto(job);
}

function getPublicScan(id) {
  pruneJobs();
  const job = jobs.get(id);
  if (!job) {
    throw new AppError(404, 'Public scan not found or expired', { code: 'PUBLIC_SCAN_NOT_FOUND' });
  }
  return { scan: scanDto(job), candidates: job.candidates.map(candidateDto) };
}

function scanDto(job) {
  return {
    id: job.id,
    workspaceId: '',
    userId: '',
    domain: job.domain,
    status: job.status,
    progress: { ...job.progress },
    counts: { ...job.counts },
    original: { ...job.original },
    options: { ...job.options },
    error: job.error,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    lastCheckedAt: job.lastCheckedAt,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function candidateDto(candidate) {
  return {
    ...candidate,
    detectionReasons: [...candidate.detectionReasons],
    techniques: [...candidate.techniques],
    rdap: { ...candidate.rdap, rdapStatuses: [...(candidate.rdap.rdapStatuses || [])] },
    tls: { ...candidate.tls },
    risk: { ...candidate.risk, reasons: [...candidate.risk.reasons], evidence: [...candidate.risk.evidence] },
  };
}

module.exports = {
  lookupPublicDomain,
  startPublicScan,
  getPublicScan,
  __resetJobs: () => jobs.clear(),
};
