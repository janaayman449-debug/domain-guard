const config = require('../config/env');

function line(level, message, meta) {
  const payload = {
    time: new Date().toISOString(),
    level,
    message,
    ...(meta && typeof meta === 'object' ? meta : {}),
  };
  const text = JSON.stringify(payload);
  if (level === 'error') console.error(text);
  else if (level === 'warn') console.warn(text);
  else console.log(text);
}

module.exports = {
  info: (message, meta) => line('info', message, meta),
  warn: (message, meta) => line('warn', message, meta),
  error: (message, meta) => line('error', message, meta),
  debug: (message, meta) => {
    if (!config.isProduction) line('debug', message, meta);
  },
};
