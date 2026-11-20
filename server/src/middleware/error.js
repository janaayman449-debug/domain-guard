const config = require('../config/env');
const logger = require('../utils/logger');
const { failure } = require('../utils/apiResponse');

// eslint-disable-next-line no-unused-vars
module.exports = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Internal server error';
  let details = err.details;

  if (err.name === 'ValidationError') {
    statusCode = 422;
    code = 'VALIDATION_ERROR';
    message = 'Database validation failed';
    details = Object.values(err.errors).map((item) => ({ field: item.path, message: item.message }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_VALUE';
    message = 'A record with this value already exists';
    details = Object.keys(err.keyValue || {}).map((field) => ({
      field,
      message: `${field} is already in use`,
    }));
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Request body contains invalid JSON';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large';
  }

  if (statusCode >= 500) {
    logger.error('Unhandled request error', {
      requestId: req.id,
      path: req.originalUrl,
      method: req.method,
      error: err.message,
      stack: config.isProduction ? undefined : err.stack,
    });
  }

  if (statusCode >= 500 && config.isProduction) {
    message = 'Internal server error';
    details = undefined;
  }

  return failure(res, statusCode, message, {
    code,
    details,
    requestId: req.id,
  });
};
