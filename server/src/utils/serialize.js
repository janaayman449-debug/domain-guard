function serialize(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(serialize);
  if (value instanceof Date) return value;
  if (typeof value.toHexString === 'function') return value.toHexString();

  if (typeof value.toObject === 'function') {
    const object = value.toObject({ virtuals: false });
    return serialize(object);
  }

  if (typeof value === 'object') {
    const out = {};
    for (const [key, nested] of Object.entries(value)) {
      if (key === '_id') {
        out.id = String(nested);
        continue;
      }
      if (key === '__v') continue;
      if (key === 'password') continue;
      out[key] = serialize(nested);
    }
    if (!out.id && value._id) out.id = String(value._id);
    return out;
  }

  return value;
}

module.exports = { serialize };
