const Client = require('../models/Client');
const Domain = require('../models/Domain');
const AppError = require('../utils/AppError');
const { RENEWAL_STATUSES } = require('../utils/constants');
const {
  normalizeDomainName,
  parseDate,
  applyDerivedState,
} = require('./domain.service');

const HEADER_ALIASES = {
  name: 'name',
  domain: 'name',
  domainname: 'name',
  client: 'clientName',
  clientname: 'clientName',
  company: 'clientCompany',
  clientcompany: 'clientCompany',
  email: 'clientEmail',
  clientemail: 'clientEmail',
  registrar: 'registrar',
  expirationdate: 'expirationDate',
  expiry: 'expirationDate',
  expirydate: 'expirationDate',
  renewalstatus: 'renewalStatus',
  notes: 'renewalNotes',
  renewalnotes: 'renewalNotes',
  clientid: 'clientId',
};

function normalizeHeader(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function parseCsv(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((value) => String(value).trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => String(value).trim() !== '')) rows.push(row);
  if (!rows.length) return [];

  const headers = rows[0].map((header) => HEADER_ALIASES[normalizeHeader(header)] || '');
  return rows.slice(1).map((values) => {
    const record = {};
    headers.forEach((header, index) => {
      if (header) record[header] = String(values[index] ?? '').trim();
    });
    return record;
  });
}

function normalizeRows(payload = {}) {
  if (Array.isArray(payload.rows)) {
    return payload.rows
      .filter((row) => row && typeof row === 'object')
      .map((row) => {
        const normalized = {};
        for (const [key, value] of Object.entries(row)) {
          const header = HEADER_ALIASES[normalizeHeader(key)];
          if (header) normalized[header] = String(value ?? '').trim();
        }
        return normalized;
      });
  }
  if (typeof payload.csv === 'string') return parseCsv(payload.csv);
  return [];
}

async function resolveClient(workspaceId, row, user, cache, createdClientIds) {
  if (row.clientId) {
    const key = `id:${row.clientId}`;
    if (cache.has(key)) return cache.get(key);
    const client = await Client.findOne({ _id: row.clientId, workspaceId });
    if (client) cache.set(key, client);
    if (client) return client;
  }

  const email = String(row.clientEmail || '').trim().toLowerCase();
  if (email) {
    const key = `email:${email}`;
    if (cache.has(key)) return cache.get(key);
    const client = await Client.findOne({ workspaceId, email });
    if (client) {
      cache.set(key, client);
      return client;
    }
  }

  const name = String(row.clientName || '').trim();
  const company = String(row.clientCompany || '').trim();
  if (name || company) {
    const key = `name:${(name || company).toLowerCase()}`;
    if (cache.has(key)) return cache.get(key);
    const query = company
      ? { workspaceId, $or: [{ company }, { name: name || company }] }
      : { workspaceId, name };
    const client = await Client.findOne(query);
    if (client) {
      cache.set(key, client);
      return client;
    }

    const created = await Client.create({
      workspaceId,
      name: name || company || 'Imported client',
      company: company || name || 'Imported client',
      email,
      createdBy: user._id,
    });
    cache.set(key, created);
    createdClientIds.add(String(created._id));
    if (email) cache.set(`email:${email}`, created);
    return created;
  }

  return null;
}

async function importDomains(workspaceId, payload, user, options = {}) {
  const rows = normalizeRows(payload);
  if (!rows.length) {
    throw new AppError(422, 'The import file did not contain any rows. Include a header row and at least one domain.', {
      code: 'EMPTY_IMPORT',
    });
  }
  if (rows.length > (options.maxRows || 1000)) {
    throw new AppError(422, `A single import is limited to ${options.maxRows || 1000} rows.`, {
      code: 'IMPORT_TOO_LARGE',
    });
  }

  const clients = new Map();
  const createdClientIds = new Set();
  const results = [];
  const summary = {
    total: rows.length,
    created: 0,
    updated: 0,
    failed: 0,
    createdClients: 0,
  };

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const rowNumber = index + 2;
    try {
      const name = normalizeDomainName(row.name);
      const client = await resolveClient(workspaceId, row, user, clients, createdClientIds);
      if (!client) {
        throw new AppError(
          422,
          'A client is required. Provide clientId, clientName, clientCompany, or clientEmail for each row.',
          { code: 'CLIENT_REQUIRED' },
        );
      }

      const expirationDate = row.expirationDate ? parseDate(row.expirationDate, 'expirationDate') : undefined;
      const renewalStatus = row.renewalStatus && RENEWAL_STATUSES.includes(row.renewalStatus)
        ? row.renewalStatus
        : undefined;
      const registrar = row.registrar || undefined;
      const renewalNotes = row.renewalNotes || undefined;

      let domain = await Domain.findOne({ workspaceId, name });
      if (domain) {
        if (registrar !== undefined) domain.registrar = registrar;
        if (renewalStatus !== undefined) domain.renewalStatus = renewalStatus;
        if (renewalNotes !== undefined) domain.renewalNotes = renewalNotes;
        if (expirationDate !== undefined) {
          domain.expirationDate = expirationDate;
          domain.expirationSource = expirationDate ? 'manual' : 'unknown';
          domain.expiryConfidence = expirationDate ? 'unverified' : 'unknown';
          domain.expiryUpdatedAt = new Date();
          domain.expiryUpdatedBy = user._id;
        }
        if (String(domain.clientId) !== String(client._id)) domain.clientId = client._id;
        applyDerivedState(domain);
        await domain.save();
        summary.updated += 1;
        results.push({ row: rowNumber, name, status: 'updated', message: 'Existing domain updated.' });
        continue;
      }

      domain = new Domain({
        workspaceId,
        clientId: client._id,
        name,
        registrar: registrar || '',
        expirationDate: expirationDate || null,
        expirationSource: expirationDate ? 'manual' : 'unknown',
        expiryConfidence: expirationDate ? 'unverified' : 'unknown',
        expiryUpdatedAt: expirationDate ? new Date() : null,
        expiryUpdatedBy: expirationDate ? user._id : null,
        renewalStatus: renewalStatus || 'Upcoming',
        renewalNotes: renewalNotes || '',
        createdBy: user._id,
      });
      applyDerivedState(domain);
      await domain.save();
      summary.created += 1;
      results.push({ row: rowNumber, name, status: 'created', message: 'Domain created.' });
    } catch (error) {
      summary.failed += 1;
      results.push({
        row: rowNumber,
        name: row.name || '',
        status: 'failed',
        message: error instanceof AppError ? error.message : 'The row could not be imported.',
      });
    }
  }

  summary.createdClients = createdClientIds.size;

  return { summary, results };
}

module.exports = { importDomains, parseCsv, normalizeRows };
