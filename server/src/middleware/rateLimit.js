const { rateLimit } = require('express-rate-limit');
const config = require('../config/env');
const { failure } = require('../utils/apiResponse');

function createLimiter(max, code, message) {
  return rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !config.rateLimit.enabled || config.isTest,
    handler: (req, res) => failure(res, 429, message, { code, requestId: req.id }),
  });
}

const apiLimiter = createLimiter(
  config.rateLimit.max,
  'RATE_LIMITED',
  'Too many requests. Please retry later.',
);

const authLimiter = createLimiter(
  config.rateLimit.authMax,
  'AUTH_RATE_LIMITED',
  'Too many authentication attempts. Please retry later.',
);

const monitoringLimiter = createLimiter(
  config.rateLimit.monitoringMax,
  'MONITORING_RATE_LIMITED',
  'Too many monitoring requests. Please retry later.',
);

const deliveryLimiter = createLimiter(
  config.rateLimit.deliveryMax,
  'DELIVERY_RATE_LIMITED',
  'Too many delivery test requests. Please retry later.',
);

module.exports = { apiLimiter, authLimiter, monitoringLimiter, deliveryLimiter };
