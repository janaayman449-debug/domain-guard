const config = require('../config/env');

function cookieMaxAgeMs() {
  const days = config.auth?.refreshTokenTtlDays || 7;
  return days * 24 * 60 * 60 * 1000;
}

function baseOptions(maxAge) {
  return {
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

function setRefreshCookie(res, plainToken) {
  res.cookie('refreshToken', plainToken, {
    ...baseOptions(cookieMaxAgeMs()),
    httpOnly: true,
  });
}

function setCsrfCookie(res, plainToken) {
  res.cookie('csrfToken', plainToken, {
    ...baseOptions(cookieMaxAgeMs()),
    httpOnly: false,
  });
}

function setSessionCookies(res, { refreshPlain, csrfPlain }) {
  setRefreshCookie(res, refreshPlain);
  setCsrfCookie(res, csrfPlain);
}

function clearSessionCookies(res) {
  const cleared = { ...baseOptions(0), expires: new Date(0) };
  res.cookie('refreshToken', '', { ...cleared, httpOnly: true });
  res.cookie('csrfToken', '', { ...cleared, httpOnly: false });
}

module.exports = { setRefreshCookie, setCsrfCookie, setSessionCookies, clearSessionCookies };
