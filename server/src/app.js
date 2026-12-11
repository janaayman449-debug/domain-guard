const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const mongoose = require('mongoose');
const config = require('./config/env');
const requestId = require('./middleware/requestId');
const cookieParser = require('./middleware/cookies');
const { mongoSanitize } = require('./utils/sanitize');
const { apiLimiter } = require('./middleware/rateLimit');
const { failure } = require('./utils/apiResponse');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/error');
const logger = require('./utils/logger');
const AppError = require('./utils/AppError');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use(requestId);
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin)) return callback(null, true);
      return callback(
        new AppError(403, `Origin ${origin} is not allowed by CORS`, { code: 'CORS_FORBIDDEN' }),
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Workspace-Id', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
    maxAge: 86400,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser);
app.use(mongoSanitize);

if (!config.isTest) {
  // Bearer share tokens live in the URL; never persist them in logs.
  morgan.token('safeurl', (req) =>
    String(req.originalUrl || req.url || '').replace(
      /\/api\/public\/shares\/[0-9a-f]{16,}/i,
      '/api/public/shares/[redacted]',
    ),
  );
  app.use(
    morgan(':method :safeurl :status :res[content-length] - :response-time ms', {
      stream: { write: (message) => logger.info(message.trim()) },
    }),
  );
}

app.get('/', (_req, res) =>
  res.json({
    success: true,
    data: {
      service: 'DomainGuard API',
      version: '1.0.0',
      documentation: '/api/docs',
      health: '/api/health',
    },
  }),
);

app.get('/api/health', async (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  let latencyMs = null;
  if (connected) {
    try {
      const started = Date.now();
      await mongoose.connection.db.admin().ping();
      latencyMs = Date.now() - started;
    } catch (error) {
      return failure(res, 503, 'Database ping failed', {
        code: 'DATABASE_UNAVAILABLE',
        details: [{ field: 'database', message: error.message }],
      });
    }
  }
  if (!connected) {
    return failure(res, 503, 'Database is not connected', { code: 'DATABASE_UNAVAILABLE' });
  }
  return res.json({
    success: true,
    data: {
      status: 'ok',
      database: 'connected',
      databaseLatencyMs: latencyMs,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

app.get('/api/health/live', (_req, res) =>
  res.json({ success: true, data: { status: 'ok', timestamp: new Date().toISOString() } }),
);

app.use('/api/docs', require('./routes/docs.routes'));
app.use('/api', apiLimiter);
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/workspace', require('./routes/workspace.routes'));
app.use('/api/clients', require('./routes/client.routes'));
app.use('/api/domains', require('./routes/domain.routes'));
app.use('/api/monitoring', require('./routes/monitoring.routes'));
app.use('/api/dashboard', require('./routes/dashboard.routes'));
app.use('/api/renewals', require('./routes/renewal.routes'));
app.use('/api/notifications', require('./routes/notification.routes'));
app.use('/api/reports', require('./routes/report.routes'));
app.use('/api/audit-logs', require('./routes/audit.routes'));
app.use('/api/shares', require('./routes/share.routes'));
app.use('/api/public/shares', require('./routes/public-share.routes'));
app.use('/api/public', require('./routes/public.routes'));
app.use('/api/team', require('./routes/team.routes'));
app.use('/api/intelligence', require('./routes/intelligence.routes'));
app.use('/api/admin', require('./routes/admin.routes'));

// API v1 dual-mount - reuse exact same route modules
app.use('/api/v1', apiLimiter);
app.use('/api/v1/auth', require('./routes/auth.routes'));
app.use('/api/v1/workspace', require('./routes/workspace.routes'));
app.use('/api/v1/clients', require('./routes/client.routes'));
app.use('/api/v1/domains', require('./routes/domain.routes'));
app.use('/api/v1/monitoring', require('./routes/monitoring.routes'));
app.use('/api/v1/dashboard', require('./routes/dashboard.routes'));
app.use('/api/v1/renewals', require('./routes/renewal.routes'));
app.use('/api/v1/notifications', require('./routes/notification.routes'));
app.use('/api/v1/reports', require('./routes/report.routes'));
app.use('/api/v1/audit-logs', require('./routes/audit.routes'));
app.use('/api/v1/shares', require('./routes/share.routes'));
app.use('/api/v1/public/shares', require('./routes/public-share.routes'));
app.use('/api/v1/public', require('./routes/public.routes'));
app.use('/api/v1/team', require('./routes/team.routes'));
app.use('/api/v1/intelligence', require('./routes/intelligence.routes'));
app.use('/api/v1/admin', require('./routes/admin.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
