function success(res, data = null, statusCode = 200, meta) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(statusCode).json(body);
}

function failure(res, statusCode, message, options = {}) {
  const body = {
    success: false,
    error: {
      code: options.code || 'REQUEST_FAILED',
      message,
      ...(options.details ? { details: options.details } : {}),
    },
  };
  if (options.data !== undefined) body.data = options.data;
  if (options.requestId) body.requestId = options.requestId;
  return res.status(statusCode).json(body);
}

module.exports = { success, failure };
