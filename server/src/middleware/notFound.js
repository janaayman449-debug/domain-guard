const { failure } = require('../utils/apiResponse');

module.exports = (req, res) =>
  failure(res, 404, `Route ${req.method} ${req.originalUrl} does not exist`, {
    code: 'ROUTE_NOT_FOUND',
    requestId: req.id,
  });
