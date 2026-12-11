module.exports = function cookieParser(req, _res, next) {
  req.cookies = {};
  const raw = req.headers.cookie;
  if (typeof raw === 'string' && raw.length > 0) {
    for (const part of raw.split(';')) {
      const eq = part.indexOf('=');
      if (eq < 1) continue;
      const key = part.slice(0, eq).trim();
      if (!key || req.cookies[key] !== undefined) continue;
      let value = part.slice(eq + 1).trim();
      try {
        value = decodeURIComponent(value);
      } catch (_error) {
        // Keep the raw value when it is not valid percent-encoding.
      }
      req.cookies[key] = value;
    }
  }
  next();
};
