function positiveInt(value, fallback, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function pagination(req, options = {}) {
  const defaultLimit = options.defaultLimit || 20;
  const maxLimit = options.maxLimit || 100;
  const page = positiveInt(req.query.page, 1, 1000000);
  const limit = positiveInt(req.query.limit, defaultLimit, maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

function paginationMeta(total, page, limit) {
  const pages = Math.max(Math.ceil(total / limit), 1);
  return {
    total,
    page,
    limit,
    pages,
    hasNextPage: page < pages,
    hasPreviousPage: page > 1,
  };
}

function sortOptions(req, allowedFields, defaultSort = '-createdAt') {
  const requested = String(req.query.sortBy || '').trim();
  if (!requested || !allowedFields.includes(requested)) return defaultSort;
  const order = String(req.query.sortOrder || 'desc').toLowerCase() === 'asc' ? 1 : -1;
  return { [requested]: order };
}

module.exports = { pagination, paginationMeta, sortOptions };
