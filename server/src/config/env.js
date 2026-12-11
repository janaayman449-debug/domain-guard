const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'insecure-development-secret-change-me-now';

if (nodeEnv === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters in production');
  }
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required in production');
  }
}

const corsOrigins = (process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || 'http://localhost:4200,http://127.0.0.1:4200')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: number(process.env.PORT, 5000),
  apiBasePath: process.env.API_BASE_PATH || '/api',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/domainguard',
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    issuer: process.env.JWT_ISSUER || 'domainguard-api',
    audience: process.env.JWT_AUDIENCE || 'domainguard-web',
  },
  auth: {
    refreshTokenTtlDays: number(process.env.REFRESH_TOKEN_TTL_DAYS, 7),
    maxSessionsPerUser: number(process.env.MAX_SESSIONS_PER_USER, 5),
    rotationGraceMs: number(process.env.REFRESH_ROTATION_GRACE_MS, 10000),
  },
  corsOrigins,
  rateLimit: {
    enabled: bool(process.env.RATE_LIMIT_ENABLED, true),
    windowMs: number(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: number(process.env.RATE_LIMIT_MAX, 300),
    authMax: number(process.env.AUTH_RATE_LIMIT_MAX, 20),
    monitoringMax: number(process.env.MONITORING_RATE_LIMIT_MAX, 60),
    deliveryMax: number(process.env.DELIVERY_RATE_LIMIT_MAX, 10),
    intelligenceMax: number(process.env.INTELLIGENCE_RATE_LIMIT_MAX, 20),
    publicLookupMax: number(process.env.PUBLIC_LOOKUP_RATE_LIMIT_MAX, 40),
    publicScanMax: number(process.env.PUBLIC_SCAN_RATE_LIMIT_MAX, 8),
  },
  rdap: {
    bootstrapUrl: process.env.RDAP_BOOTSTRAP_URL || 'https://data.iana.org/rdap/dns.json',
    fallbackBaseUrl: process.env.RDAP_FALLBACK_BASE_URL || 'https://rdap.org/',
    timeoutMs: number(process.env.RDAP_TIMEOUT_MS, 12000),
    bootstrapTtlMs: number(process.env.RDAP_BOOTSTRAP_TTL_MS, 24 * 60 * 60 * 1000),
    userAgent: process.env.RDAP_USER_AGENT || 'DomainGuard-Monitor/1.0 (+https://domainguard.local)',
  },
  monitoring: {
    cron: process.env.MONITORING_CRON || '0 */6 * * *',
    concurrency: Math.min(Math.max(number(process.env.MONITORING_CONCURRENCY, 3), 1), 10),
    batchSize: Math.max(number(process.env.MONITORING_BATCH_SIZE, 250), 1),
    runOnStartup: bool(process.env.MONITORING_RUN_ON_STARTUP, false),
    notificationsCron: process.env.NOTIFICATIONS_CRON || '0 8 * * *',
    cronEnabled: bool(process.env.CRON_ENABLED, true),
    timezone: process.env.CRON_TIMEZONE || 'UTC',
  },
  ssl: {
    enabled: bool(process.env.SSL_MONITORING_ENABLED, true),
    cron: process.env.SSL_MONITORING_CRON || '15 */12 * * *',
    concurrency: Math.min(Math.max(number(process.env.SSL_MONITORING_CONCURRENCY, 4), 1), 12),
    batchSize: Math.max(number(process.env.SSL_MONITORING_BATCH_SIZE, 250), 1),
    timeoutMs: Math.min(Math.max(number(process.env.SSL_TIMEOUT_MS, 10000), 1000), 60000),
    minimumAgeHours: Math.min(Math.max(number(process.env.SSL_MINIMUM_AGE_HOURS, 12), 1), 168),
    runOnStartup: bool(process.env.SSL_RUN_ON_STARTUP, false),
  },
  intelligence: {
    maxCandidates: Math.min(Math.max(number(process.env.INTELLIGENCE_MAX_CANDIDATES, 30), 1), 100),
    hardCandidateLimit: Math.min(
      Math.max(number(process.env.INTELLIGENCE_HARD_CANDIDATE_LIMIT, 60), 1),
      150,
    ),
    concurrency: Math.min(Math.max(number(process.env.INTELLIGENCE_CONCURRENCY, 4), 1), 10),
    tlsConcurrency: Math.min(Math.max(number(process.env.INTELLIGENCE_TLS_CONCURRENCY, 3), 1), 8),
    cacheTtlMs: Math.min(
      Math.max(number(process.env.INTELLIGENCE_CACHE_TTL_MS, 15 * 60 * 1000), 1000),
      24 * 60 * 60 * 1000,
    ),
    rdapTimeoutMs: Math.min(
      Math.max(number(process.env.INTELLIGENCE_RDAP_TIMEOUT_MS, 10000), 1000),
      60000,
    ),
    tlsTimeoutMs: Math.min(
      Math.max(number(process.env.INTELLIGENCE_TLS_TIMEOUT_MS, 8000), 1000),
      60000,
    ),
    tlsEnabled: bool(process.env.INTELLIGENCE_TLS_ENABLED, true),
    scanStaleMs: Math.min(
      Math.max(number(process.env.INTELLIGENCE_SCAN_STALE_MS, 15 * 60 * 1000), 60000),
      60 * 60 * 1000,
    ),
    tlds: String(
      process.env.INTELLIGENCE_TLDS ||
        'net,org,co,info,biz,xyz,online,site,top,club,app,dev,io,ai',
    )
      .split(',')
      .map((value) => value.trim().toLowerCase().replace(/^\./, ''))
      .filter(Boolean),
    keywords: String(
      process.env.INTELLIGENCE_KEYWORDS ||
        'login,secure,account,support,verification,verify,signin,portal,wallet,update',
    )
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  },
  // Anonymous tools on the public landing page. Jobs live in memory only, use
  // a random id, expire quickly and are never written to a workspace.
  publicIntelligence: {
    maxCandidates: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_MAX_CANDIDATES, 12), 1),
      20,
    ),
    concurrency: Math.min(Math.max(number(process.env.PUBLIC_INTELLIGENCE_CONCURRENCY, 4), 1), 6),
    tlsConcurrency: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_TLS_CONCURRENCY, 3), 1),
      4,
    ),
    tlsCheckLimit: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_TLS_CHECK_LIMIT, 6), 0),
      12,
    ),
    rdapTimeoutMs: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_RDAP_TIMEOUT_MS, 7000), 1000),
      15000,
    ),
    tlsTimeoutMs: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_TLS_TIMEOUT_MS, 6000), 1000),
      15000,
    ),
    jobTtlMs: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_JOB_TTL_MS, 15 * 60 * 1000), 60 * 1000),
      60 * 60 * 1000,
    ),
    maxActiveJobs: Math.min(
      Math.max(number(process.env.PUBLIC_INTELLIGENCE_MAX_ACTIVE_JOBS, 25), 1),
      100,
    ),
  },
  whatsapp: {
    enabled: bool(process.env.WHATSAPP_ENABLED, true),
    provider: process.env.WHATSAPP_PROVIDER || 'meta',
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v20.0',
    templateName: process.env.WHATSAPP_TEMPLATE_NAME || '',
    templateLanguage: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US',
    timeoutMs: Math.min(Math.max(number(process.env.WHATSAPP_TIMEOUT_MS, 10000), 1000), 60000),
  },
  email: {
    host: process.env.SMTP_HOST || '',
    port: number(process.env.SMTP_PORT, 587),
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || '',
    replyTo: process.env.EMAIL_REPLY_TO || '',
    appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:4200',
  },
  seed: {
    superAdminName: process.env.SUPER_ADMIN_NAME || 'Platform Administrator',
    superAdminEmail: process.env.SUPER_ADMIN_EMAIL || '',
    superAdminPassword: process.env.SUPER_ADMIN_PASSWORD || '',
    demoData: bool(process.env.SEED_DEMO_DATA, false),
    demoPassword: process.env.SEED_DEMO_PASSWORD || 'DemoPass123!',
  },
  trustProxy: number(process.env.TRUST_PROXY, 1),
});
