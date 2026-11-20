function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Date) return value;

  const clean = {};
  for (const [key, nested] of Object.entries(value)) {
    if (key.startsWith('$') || key.includes('.') || ['__proto__', 'constructor', 'prototype'].includes(key)) {
      continue;
    }
    clean[key] = sanitize(nested);
  }
  return clean;
}

function mongoSanitize(req, _res, next) {
  if (req.body && typeof req.body === 'object') req.body = sanitize(req.body);
  if (req.params && typeof req.params === 'object') req.params = sanitize(req.params);
  if (req.query && typeof req.query === 'object') {
    const cleaned = sanitize(req.query);
    for (const key of Object.keys(req.query)) delete req.query[key];
    Object.assign(req.query, cleaned);
  }
  next();
}

module.exports = { sanitize, mongoSanitize };
