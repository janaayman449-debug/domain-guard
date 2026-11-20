const express = require('express');
const path = require('node:path');
const fs = require('node:fs');

const router = express.Router();
const specPath = path.resolve(__dirname, '../../docs/openapi.json');

router.get('/openapi.json', (_req, res) => {
  if (!fs.existsSync(specPath)) {
    return res.status(404).json({ success: false, error: { code: 'DOCS_NOT_FOUND', message: 'OpenAPI spec not found' } });
  }
  return res.sendFile(specPath);
});

router.get('/', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html><head><meta charset="utf-8"><title>DomainGuard API</title>
<style>body{font-family:system-ui,sans-serif;background:#070907;color:#d8eed8;max-width:900px;margin:48px auto;padding:0 24px;line-height:1.6}a{color:#00ff66}code{background:#121812;padding:2px 6px;border-radius:4px}</style>
</head><body>
<h1>DomainGuard API</h1>
<p>Production REST API for multi-tenant domain expiry monitoring, live RDAP checks, renewals, notifications and reports.</p>
<ul>
<li><a href="/api/docs/openapi.json">OpenAPI 3.1 specification</a></li>
<li><a href="/api/health">Health check</a></li>
</ul>
<p>Authenticate with <code>Authorization: Bearer &lt;jwt&gt;</code>. Super admins must send <code>X-Workspace-Id</code> when accessing tenant resources.</p>
<p>See <code>server/README.md</code> for setup, environment variables and the Postman collection.</p>
</body></html>`);
});

module.exports = router;
