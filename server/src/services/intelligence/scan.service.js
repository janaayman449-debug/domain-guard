const IntelligenceScan = require('../../models/IntelligenceScan');
const IntelligenceCandidate = require('../../models/IntelligenceCandidate');
const config = require('../../config/env');
const logger = require('../../utils/logger');
const AppError = require('../../utils/AppError');
const { serialize } = require('../../utils/serialize');
const { pagination, paginationMeta } = require('../../utils/pagination');
const { escapeRegex } = require('../../utils/escapeRegex');
const { daysUntil } = require('../../utils/status');
const { generateCandidates, normalizeDomain } = require('./detection.service');
const { verifyRdap } = require('./rdap-verification.service');
const { verifyTls } = require('./tls-verification.service');
const { assessRisk } = require('./risk.service');
const { runPool } = require('../monitoring.service');
const { createNotification } = require('../notification.service');
const { INTELLIGENCE_SCAN_STATUSES } = require('../../utils/constants');

const FAILURE_REGISTRATION_STATUSES = ['Lookup Failed', 'Rate Limited'];
const TERMINAL_STATUSES = ['completed', 'partial', 'failed'];

function clamp(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function dateKey(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function toBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
}

function scanDto(doc) {
  const object = serialize(doc);
  if (!object) return null;
  object.id = object.id || String(doc?._id || '');
  return object;
}

function candidateDto(doc) {
  const object = serialize(doc);
  if (!object) return null;
  object.id = object.id || String(doc?._id || '');
  return object;
}

function applyOriginalRdap(scan, rdap) {
  scan.original.registrationStatus = rdap.registrationStatus;
  scan.original.registrar = rdap.registrar || '';
  scan.original.creationDate = rdap.creationDate || null;
  scan.original.expirationDate = rdap.expirationDate || null;
  scan.original.daysRemaining = rdap.daysRemaining ?? null;
  scan.original.rdapStatus = rdap.errorCode || rdap.status || '';
  scan.original.rdapCheckedAt = rdap.checkedAt || new Date();
  scan.original.rdapMessage = rdap.message || '';
}

function applyOriginalTls(scan, tls) {
  scan.original.tlsStatus = tls.status || 'Unknown';
  scan.original.tlsExpirationDate = tls.expirationDate || null;
  scan.original.tlsDaysRemaining = tls.daysRemaining ?? null;
  scan.original.tlsIssuer = tls.issuer || '';
  scan.original.tlsCheckedAt = tls.checkedAt || new Date();
  scan.original.tlsMessage = tls.message || '';
  scan.original.tlsErrorCode = tls.errorCode || '';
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

function candidateRiskInput(candidate) {
  const raw = typeof candidate.toObject === 'function' ? candidate.toObject() : candidate;
  return {
    similarityScore: raw.similarityScore,
    techniques: raw.techniques,
    registrationStatus: raw.registrationStatus,
    tls: raw.tls,
  };
}

async function findPreviousScan(scan) {
  return IntelligenceScan.findOne({
    workspaceId: scan.workspaceId,
    domain: scan.domain,
    _id: { $ne: scan._id },
    status: { $in: ['completed', 'partial'] },
    createdAt: { $lt: scan.createdAt },
  })
    .sort({ createdAt: -1 })
    .lean();
}

async function createNotificationsForScan(scan, candidates) {
  const previous = await findPreviousScan(scan);
  const previousCandidates = previous
    ? await IntelligenceCandidate.find({ scanId: previous._id }).lean()
    : [];
  const previousMap = new Map(previousCandidates.map((item) => [item.domain, item]));
  const now = new Date();
  let created = 0;
  const maxNotifications = 20;

  const notify = async (payload) => {
    if (created >= maxNotifications) return;
    try {
      const result = await createNotification(payload);
      if (result?.created) created += 1;
    } catch (error) {
      logger.error('Intelligence notification failed', { error: error.message });
    }
  };

  for (const candidate of candidates) {
    if (created >= maxNotifications) break;
    const raw = typeof candidate.toObject === 'function' ? candidate.toObject() : candidate;
    const prior = previousMap.get(raw.domain);
    const registeredNow = raw.registrationStatus === 'Registered';
    const registeredBefore = prior?.registrationStatus === 'Registered';

    if (registeredNow && !registeredBefore) {
      await notify({
        workspaceId: scan.workspaceId,
        domainId: null,
        domain: { name: raw.unicodeDomain || raw.domain },
        type: 'intelligence_registered',
        title: 'Newly registered lookalike detected',
        message: `${raw.unicodeDomain || raw.domain} is a lookalike of ${scan.domain} and is now confirmed as registered by RDAP. Similarity: ${raw.similarityScore}/100. Registration is not proof of malicious activity; review the evidence before acting.`,
        uniqueKey: `${scan.workspaceId}:intelligence_registered:${scan.domain}:${raw.domain}`,
      });
    }

    if (raw.risk?.level === 'High') {
      await notify({
        workspaceId: scan.workspaceId,
        domainId: null,
        domain: { name: raw.unicodeDomain || raw.domain },
        type: 'intelligence_high_risk',
        title: 'High-risk lookalike candidate needs review',
        message: `${raw.unicodeDomain || raw.domain} was assessed as High risk (${raw.risk.score}/100) against ${scan.domain}. ${raw.risk.reasons?.join('; ') || 'Review the evidence in the scan report.'}`,
        uniqueKey: `${scan.workspaceId}:intelligence_high_risk:${scan.domain}:${raw.domain}:${dateKey(now)}`,
      });
    }

    if (prior && prior.registrationStatus !== raw.registrationStatus) {
      await notify({
        workspaceId: scan.workspaceId,
        domainId: null,
        domain: { name: raw.unicodeDomain || raw.domain },
        type: 'intelligence_registration_change',
        title: 'Lookalike registration status changed',
        message: `${raw.unicodeDomain || raw.domain} changed from ${prior.registrationStatus || 'Unknown'} to ${raw.registrationStatus || 'Unknown'} in the latest scan for ${scan.domain}.`,
        uniqueKey: `${scan.workspaceId}:intelligence_registration_change:${raw.domain}:${prior.registrationStatus}:${raw.registrationStatus}:${dateKey(now)}`,
      });
    }
  }

  if (scan.original?.expirationDate) {
    const remaining = daysUntil(scan.original.expirationDate);
    if (remaining !== null && remaining <= 30) {
      await notify({
        workspaceId: scan.workspaceId,
        domainId: null,
        domain: { name: scan.domain, expirationDate: scan.original.expirationDate },
        type: 'intelligence_expiry',
        title: remaining < 0 ? 'Scanned domain has expired' : 'Scanned domain expires soon',
        message: `${scan.domain} has an RDAP-verified expiration date and ${remaining < 0 ? `expired ${Math.abs(remaining)} day(s) ago` : `expires in ${remaining} day(s)`}. This is the domain you scanned, not a lookalike candidate.`,
        uniqueKey: `${scan.workspaceId}:intelligence_expiry:${scan.domain}:${dateKey(scan.original.expirationDate)}`,
      });
    }
  }

  if (scan.original?.tlsStatus === 'Expiring Soon' || scan.original?.tlsStatus === 'Expired') {
    await notify({
      workspaceId: scan.workspaceId,
      domainId: null,
      domain: {
        name: scan.domain,
        sslExpirationDate: scan.original.tlsExpirationDate,
        sslStatus: scan.original.tlsStatus,
      },
      type: scan.original.tlsStatus === 'Expired' ? 'ssl_expired' : 'ssl_30d',
      title: scan.original.tlsStatus === 'Expired' ? 'Scanned domain TLS certificate expired' : 'Scanned domain TLS certificate expires soon',
      message: `${scan.domain} TLS certificate status is ${scan.original.tlsStatus}. ${scan.original.tlsMessage || ''}`.trim(),
      uniqueKey: `${scan.workspaceId}:intelligence_tls:${scan.domain}:${scan.original.tlsStatus}:${dateKey(now)}`,
    });
  }
}

async function processScan(scanId, options = {}) {
  const scan = await IntelligenceScan.findById(scanId);
  if (!scan) return null;
  if (TERMINAL_STATUSES.includes(scan.status)) return scan;

  scan.status = 'running';
  scan.startedAt = scan.startedAt || new Date();
  scan.error = '';
  await scan.save();

  try {
    const rdapOptions = {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.rdapTimeoutMs || config.intelligence.rdapTimeoutMs,
    };
    const tlsOptions = {
      connectImpl: options.connectImpl,
      timeoutMs: options.tlsTimeoutMs || config.intelligence.tlsTimeoutMs,
      enabled: scan.options.includeTls,
    };

    const originalRdap = await verifyRdap(scan.domain, rdapOptions);
    applyOriginalRdap(scan, originalRdap);
    scan.progress.rdapCompleted = 1;
    if (scan.options.includeTls) {
      let originalTls;
      try {
        originalTls = await verifyTls(scan.domain, tlsOptions);
      } catch (error) {
        originalTls = {
          status: 'Unknown',
          expirationDate: null,
          daysRemaining: null,
          issuer: '',
          checkedAt: new Date(),
          errorCode: 'TLS_CHECK_FAILED',
          message: error.message || 'TLS check failed.',
          authorized: false,
          validFrom: null,
        };
      }
      applyOriginalTls(scan, originalTls);
      scan.progress.tlsCompleted = 1;
    }
    scan.progress.completed = 1;
    scan.lastCheckedAt = new Date();
    await scan.save();

    const candidates = await IntelligenceCandidate.find({ scanId: scan._id }).sort({
      similarityScore: -1,
      createdAt: 1,
    });
    let lookupFailures = 0;

    await runPool(candidates, options.concurrency || config.intelligence.concurrency, async (candidate) => {
      try {
        const rdap = await verifyRdap(candidate.domain, rdapOptions);
        applyCandidateRdap(candidate, rdap);
        candidate.risk = assessRisk(candidateRiskInput(candidate), scan.original);
        candidate.lastCheckedAt = new Date();
        await candidate.save();
        if (FAILURE_REGISTRATION_STATUSES.includes(candidate.registrationStatus)) lookupFailures += 1;
      } catch (error) {
        lookupFailures += 1;
        candidate.registrationStatus = 'Lookup Failed';
        candidate.rdap = {
          status: 'Lookup Failed',
          errorCode: 'CANDIDATE_CHECK_FAILED',
          message: error.message || 'Candidate RDAP lookup failed.',
          checkedAt: new Date(),
        };
        candidate.risk = assessRisk(candidateRiskInput(candidate), scan.original);
        candidate.lastCheckedAt = new Date();
        await candidate.save().catch(() => {});
      } finally {
        await IntelligenceScan.updateOne(
          { _id: scan._id },
          { $inc: { 'progress.rdapCompleted': 1 } },
        ).catch(() => {});
        if (!scan.options.includeTls || candidate.registrationStatus !== 'Registered') {
          await IntelligenceScan.updateOne(
            { _id: scan._id },
            { $inc: { 'progress.completed': 1 } },
          ).catch(() => {});
        }
      }
    });

    if (scan.options.includeTls) {
      const registered = await IntelligenceCandidate.find({
        scanId: scan._id,
        registrationStatus: 'Registered',
      }).sort({ similarityScore: -1 });

      await runPool(registered, options.tlsConcurrency || config.intelligence.tlsConcurrency, async (candidate) => {
        try {
          const tls = await verifyTls(candidate.domain, tlsOptions);
          applyCandidateTls(candidate, tls);
          candidate.risk = assessRisk(candidateRiskInput(candidate), scan.original);
          candidate.lastCheckedAt = new Date();
          await candidate.save();
        } catch (error) {
          applyCandidateTls(candidate, {
            status: 'Unknown',
            errorCode: 'TLS_CHECK_FAILED',
            message: error.message || 'TLS check failed.',
            checkedAt: new Date(),
          });
          candidate.risk = assessRisk(candidateRiskInput(candidate), scan.original);
          await candidate.save().catch(() => {});
        } finally {
          await IntelligenceScan.updateOne(
            { _id: scan._id },
            { $inc: { 'progress.tlsCompleted': 1, 'progress.completed': 1 } },
          ).catch(() => {});
        }
      });
    }

    const finalCandidates = await IntelligenceCandidate.find({ scanId: scan._id });
    const counts = {
      candidates: finalCandidates.length,
      registered: finalCandidates.filter((item) => item.registrationStatus === 'Registered').length,
      unregistered: finalCandidates.filter((item) => item.registrationStatus === 'Unregistered').length,
      highRisk: finalCandidates.filter((item) => item.risk?.level === 'High').length,
      suspicious: finalCandidates.filter((item) => item.risk?.classification === 'Suspicious').length,
      unknown: finalCandidates.filter(
        (item) => !['Registered', 'Unregistered'].includes(item.registrationStatus),
      ).length,
    };

    const latest = await IntelligenceScan.findById(scan._id);
    if (!latest) return null;
    if (TERMINAL_STATUSES.includes(latest.status)) return latest;
    latest.counts = counts;
    latest.progress.completed = finalCandidates.length + 1;
    latest.progress.rdapCompleted = finalCandidates.length + 1;
    latest.progress.tlsCompleted = scan.options.includeTls
      ? finalCandidates.filter((item) => item.registrationStatus === 'Registered').length + 1
      : 0;
    latest.progress.total = finalCandidates.length + 1;
    latest.lastCheckedAt = new Date();
    latest.completedAt = new Date();
    const originalIsDefinitive = ['Registered', 'Unregistered'].includes(
      latest.original?.registrationStatus,
    );
    latest.status = lookupFailures > 0 || !originalIsDefinitive ? 'partial' : 'completed';
    await latest.save();

    try {
      await createNotificationsForScan(latest, finalCandidates);
    } catch (error) {
      logger.error('Intelligence notification generation failed', {
        scanId: String(scan._id),
        error: error.message,
      });
    }

    return latest;
  } catch (error) {
    const failed = await IntelligenceScan.findById(scan._id);
    if (failed) {
      failed.status = 'failed';
      failed.error = 'The scan could not be completed.';
      failed.completedAt = new Date();
      failed.lastCheckedAt = new Date();
      await failed.save().catch(() => {});
    }
    logger.error('Intelligence scan failed', { scanId: String(scanId), error: error.message });
    return failed;
  }
}

async function createScan(workspaceId, userId, payload = {}) {
  const original = normalizeDomain(payload.domain);
  const maxCandidates = clamp(
    payload.maxCandidates,
    1,
    config.intelligence.hardCandidateLimit,
    config.intelligence.maxCandidates,
  );
  const includeTls = toBoolean(payload.includeTls, true);

  const running = await IntelligenceScan.findOne({
    workspaceId,
    domain: original.ascii,
    status: { $in: ['queued', 'running'] },
  }).sort({ createdAt: -1 });

  if (running) {
    const age = Date.now() - new Date(running.updatedAt || running.createdAt).getTime();
    if (age < config.intelligence.scanStaleMs) {
      return { scan: scanDto(running), duplicate: true };
    }
    running.status = 'failed';
    running.error = 'The previous scan stopped responding and was marked as timed out.';
    running.completedAt = new Date();
    await running.save();
  }

  const generated = generateCandidates(original.ascii, { maxCandidates });

  const scan = await IntelligenceScan.create({
    workspaceId,
    userId,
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
      unknown: 0,
    },
    original: {
      domain: generated.original.ascii,
      registrationStatus: 'Unknown',
      tlsStatus: 'Unknown',
    },
    options: { maxCandidates, includeTls },
  });

  try {
    if (generated.candidates.length) {
      await IntelligenceCandidate.insertMany(
        generated.candidates.map((candidate) => ({
          workspaceId,
          scanId: scan._id,
          domain: candidate.domain,
          unicodeDomain: candidate.unicodeDomain,
          similarityScore: candidate.similarityScore,
          similarityBand: candidate.similarityBand,
          detectionReasons: candidate.detectionReasons,
          techniques: candidate.techniques,
          registrationStatus: 'Unknown',
        })),
      );
    }
  } catch (error) {
    scan.status = 'failed';
    scan.error = 'Candidate generation could not be persisted.';
    logger.error('Intelligence candidates could not be persisted', {
      scanId: String(scan._id),
      error: error.message,
    });
    scan.completedAt = new Date();
    await scan.save().catch(() => {});
    throw error;
  }

  // Do not block the HTTP request on dozens of external RDAP/TLS lookups.
  // The scan is persisted immediately and the UI polls its progress.
  processScan(String(scan._id)).catch((error) => {
    logger.error('Intelligence background scan crashed', {
      scanId: String(scan._id),
      error: error.message,
    });
  });

  return { scan: scanDto(scan), duplicate: false };
}

async function listScans(workspaceId, query = {}, options = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  if (workspaceId) filter.workspaceId = workspaceId;
  else if (options.workspaceId) filter.workspaceId = options.workspaceId;
  if (query.status && INTELLIGENCE_SCAN_STATUSES.includes(query.status)) filter.status = query.status;
  if (query.domain) filter.domain = new RegExp(escapeRegex(String(query.domain).trim()), 'i');
  if (query.q) {
    const pattern = new RegExp(escapeRegex(String(query.q).trim()), 'i');
    filter.$or = [{ domain: pattern }, { 'original.registrar': pattern }];
  }

  const [scans, total] = await Promise.all([
    IntelligenceScan.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    IntelligenceScan.countDocuments(filter),
  ]);

  return { scans: scans.map(scanDto), meta: paginationMeta(total, page, limit) };
}

async function getScan(workspaceId, scanId) {
  const filter = { _id: scanId };
  if (workspaceId) filter.workspaceId = workspaceId;
  const scan = await IntelligenceScan.findOne(filter);
  if (!scan) throw new AppError(404, 'Intelligence scan not found', { code: 'SCAN_NOT_FOUND' });
  return scan;
}

async function listCandidates(workspaceId, scanId, query = {}) {
  const scan = await getScan(workspaceId, scanId);
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 25, maxLimit: 100 });
  const filter = { workspaceId: scan.workspaceId, scanId: scan._id };

  if (query.filter === 'registered') filter.registrationStatus = 'Registered';
  else if (query.filter === 'unregistered') filter.registrationStatus = 'Unregistered';
  else if (query.filter === 'high-similarity') filter.similarityScore = { $gte: 85 };
  else if (query.filter === 'high-risk') filter['risk.level'] = 'High';
  else if (query.filter === 'suspicious') filter['risk.classification'] = 'Suspicious';

  if (query.q) {
    const pattern = new RegExp(escapeRegex(String(query.q).trim()), 'i');
    filter.$or = [{ domain: pattern }, { unicodeDomain: pattern }, { detectionReasons: pattern }];
  }

  const [candidates, total] = await Promise.all([
    IntelligenceCandidate.find(filter)
      .sort({ similarityScore: -1, 'risk.score': -1, createdAt: 1 })
      .skip(skip)
      .limit(limit),
    IntelligenceCandidate.countDocuments(filter),
  ]);

  return { candidates: candidates.map(candidateDto), meta: paginationMeta(total, page, limit) };
}

async function getCandidate(workspaceId, candidateId) {
  const candidate = await IntelligenceCandidate.findOne({
    _id: candidateId,
    workspaceId,
  });
  if (!candidate) {
    throw new AppError(404, 'Intelligence candidate not found', { code: 'CANDIDATE_NOT_FOUND' });
  }
  return candidate;
}

async function rescan(workspaceId, userId, scanId) {
  const scan = await getScan(workspaceId, scanId);
  return createScan(workspaceId, userId, {
    domain: scan.domain,
    maxCandidates: scan.options?.maxCandidates,
    includeTls: scan.options?.includeTls,
  });
}

module.exports = {
  createScan,
  processScan,
  listScans,
  getScan,
  listCandidates,
  getCandidate,
  rescan,
  scanDto,
  candidateDto,
};
