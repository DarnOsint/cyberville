'use strict';

const crypto = require('crypto');
const templates = require('./_lib/templates');

const RESEND_API = 'https://api.resend.com';
const COOKIE_NAME = 'cv_mails_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MASTER_SEGMENT_NAME = 'Cyberville Security Briefing';
const BATCH_SEGMENT_PREFIX = 'Cyberville Security Briefing · Batch ';
const CONSUMED_STATUSES = new Set(['scheduled', 'queued', 'sent', 'canceled']);
const DEFAULT_SUBJECT = 'A practical security review for your business';
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const PROPERTY_DEFS = [
  { key: 'company_name', fallback_value: 'your business' },
  { key: 'consent_status', fallback_value: 'Not recorded' },
  { key: 'consent_source', fallback_value: 'Not recorded' },
  { key: 'consent_date', fallback_value: 'Not recorded' },
  { key: 'consent_evidence', fallback_value: 'Not recorded' },
];

let provisionCache = null;
const contactDetailCache = new Map();
const loginAttempts = new Map();

class HttpError extends Error {
  constructor(status, message, expose = status < 500) {
    super(message);
    this.status = status;
    this.expose = expose;
  }
}

function env(name, fallback = '') {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function getConfig() {
  const batchParsed = parseInt(env('MAILS_BATCH_SIZE', '70'), 10);
  return {
    resendKey: env('RESEND_API_KEY'),
    pin: env('MAILS_PIN'),
    pinHash: env('MAILS_PIN_HASH').toLowerCase(),
    sessionSecret: env('MAILS_SESSION_SECRET'),
    fromName: env('MAILS_FROM_NAME', 'Temi from Cyberville'),
    fromEmail: env('MAILS_FROM_EMAIL', 'temi@cyberville.tech'),
    replyTo: env('MAILS_REPLY_TO', 'enquires@cyberville.tech'),
    postalAddress: env('MAILS_POSTAL_ADDRESS', 'Cyberville · Lagos, Nigeria · Juba, South Sudan'),
    allowedDomain: env('MAILS_ALLOWED_DOMAIN', 'cyberville.tech').toLowerCase(),
    batchSize: Number.isFinite(batchParsed) ? Math.min(Math.max(batchParsed, 1), 200) : 70,
    subject: DEFAULT_SUBJECT,
    publicBaseUrl: env('MAILS_PUBLIC_BASE_URL', 'https://www.cyberville.tech').replace(/\/+$/, ''),
  };
}

function sampleSubject(subject) {
  return String(subject || '')
    .replaceAll('{{company_name}}', 'your business')
    .replaceAll('{{first_name}}', 'there');
}

function resolveTemplate(id) {
  const key = String(id || templates.defaultId || 'security').trim().toLowerCase();
  const template = templates.templates[key];
  if (!template) throw new HttpError(400, 'Choose a valid email template');
  return template;
}

function templateList() {
  return Object.values(templates.templates).map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    subject: sampleSubject(template.subject),
  }));
}

function publicConfig(cfg) {
  return {
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    replyTo: cfg.replyTo,
    postalAddress: cfg.postalAddress,
    subject: sampleSubject(resolveTemplate().subject),
    batchSize: cfg.batchSize,
    allowedDomain: cfg.allowedDomain,
    defaultTemplate: templates.defaultId || 'security',
    templates: templateList(),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function timingSafeEqualText(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function verifyPin(pin, cfg) {
  if (cfg.pinHash) {
    const digest = crypto.createHash('sha256').update(String(pin)).digest('hex');
    return timingSafeEqualText(digest, cfg.pinHash);
  }
  return Boolean(cfg.pin) && timingSafeEqualText(pin, cfg.pin);
}

function sign(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function createSession(secret) {
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
      nonce: crypto.randomBytes(12).toString('hex'),
    }),
  ).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return cookies;
}

function verifySession(req, cfg) {
  if (!cfg.sessionSecret) return false;
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  const expected = sign(payload, cfg.sessionSecret);
  if (signature.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isFinite(data.exp) && data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function isLocalRequest(req) {
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
}

function sessionCookie(req, value, maxAge) {
  const secure = isLocalRequest(req) ? '' : '; Secure';
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function checkLoginAllowed(ip) {
  const record = loginAttempts.get(ip);
  if (!record) return true;
  if (Date.now() - record.first > 15 * 60 * 1000) {
    loginAttempts.delete(ip);
    return true;
  }
  return record.count < 8;
}

function recordLoginFailure(ip) {
  const record = loginAttempts.get(ip);
  if (!record) loginAttempts.set(ip, { first: Date.now(), count: 1 });
  else record.count += 1;
}

function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

function cleanText(value, max = 200) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = req.body;
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

async function resend(method, path, body, cfg, options = {}) {
  if (!cfg.resendKey) throw new HttpError(500, 'RESEND_API_KEY is not configured');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let response;
    try {
      const headers = {
        Authorization: `Bearer ${cfg.resendKey}`,
        'Content-Type': 'application/json',
      };
      if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
      response = await fetch(`${RESEND_API}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      if (attempt < 3) {
        await sleep(400 * (attempt + 1));
        continue;
      }
      throw new HttpError(502, 'Could not reach Resend');
    }

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (response.status === 429 && attempt < 3) {
      await sleep(800 * (attempt + 1));
      continue;
    }
    if (!response.ok) {
      const message =
        (data && (data.message || (data.error && data.error.message) || data.name)) ||
        `Resend request failed (${response.status})`;
      throw new HttpError(response.status === 404 ? 404 : 502, message);
    }
    return data;
  }
  throw new HttpError(502, 'Resend request failed');
}

async function resendListAll(path, query, cfg, maxPages = 60) {
  const items = [];
  let after = null;
  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({ ...(query || {}), limit: '100' });
    if (after) params.set('after', after);
    const response = await resend('GET', `${path}?${params.toString()}`, undefined, cfg);
    const data = Array.isArray(response?.data) ? response.data : [];
    items.push(...data);
    if (!response?.has_more || data.length === 0) break;
    const last = data[data.length - 1];
    if (!last?.id) break;
    after = last.id;
  }
  return items;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function ensureProvisioned(cfg) {
  const cacheKey = cfg.resendKey
    ? crypto.createHash('sha256').update(cfg.resendKey).digest('hex').slice(0, 16)
    : '';
  if (provisionCache && provisionCache.key === cacheKey && Date.now() - provisionCache.at < 5 * 60 * 1000) {
    return provisionCache.value;
  }

  const [segments, properties] = await Promise.all([
    resendListAll('/segments', {}, cfg),
    resendListAll('/contact-properties', {}, cfg),
  ]);

  let master = segments.find((segment) => segment.name === MASTER_SEGMENT_NAME);
  if (!master) {
    master = await resend('POST', '/segments', { name: MASTER_SEGMENT_NAME }, cfg);
  }

  const existingKeys = new Set(properties.map((property) => property.key));
  for (const definition of PROPERTY_DEFS) {
    if (existingKeys.has(definition.key)) continue;
    try {
      await resend(
        'POST',
        '/contact-properties',
        { key: definition.key, type: 'string', fallback_value: definition.fallback_value },
        cfg,
      );
    } catch (err) {
      if (!/already exists/i.test(err.message)) throw err;
    }
  }

  const value = { masterSegmentId: master.id };
  provisionCache = { key: cacheKey, at: Date.now(), value };
  return value;
}

function latestBroadcastsBySegment(broadcasts) {
  const map = new Map();
  for (const broadcast of broadcasts) {
    const segmentId = broadcast.segment_id || broadcast.audience_id;
    if (!segmentId) continue;
    const existing = map.get(segmentId);
    if (!existing || String(broadcast.created_at || '') > String(existing.created_at || '')) {
      map.set(segmentId, broadcast);
    }
  }
  return map;
}

function batchSegments(segments) {
  return segments
    .filter((segment) => typeof segment.name === 'string' && segment.name.startsWith(BATCH_SEGMENT_PREFIX))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function nextBatchSequence(segments) {
  let max = 0;
  for (const segment of segments) {
    if (!segment.name || !segment.name.startsWith(BATCH_SEGMENT_PREFIX)) continue;
    const parsed = parseInt(segment.name.slice(BATCH_SEGMENT_PREFIX.length), 10);
    if (Number.isFinite(parsed) && parsed > max) max = parsed;
  }
  return max + 1;
}

function batchName(sequence) {
  return `${BATCH_SEGMENT_PREFIX}${String(sequence).padStart(3, '0')}`;
}

async function batchContacts(segmentId, cfg) {
  return resendListAll('/contacts', { segment_id: segmentId }, cfg);
}

function propertyValue(contact, key) {
  const property = contact?.properties?.[key];
  if (property && typeof property === 'object') return property.value ?? '';
  return property ?? '';
}

function serializeContact(contact) {
  return {
    id: contact.id,
    email: contact.email,
    first_name: contact.first_name || '',
    company_name: String(propertyValue(contact, 'company_name') || ''),
    consent_status: String(propertyValue(contact, 'consent_status') || ''),
    consent_source: String(propertyValue(contact, 'consent_source') || ''),
    consent_date: String(propertyValue(contact, 'consent_date') || ''),
    consent_evidence: String(propertyValue(contact, 'consent_evidence') || ''),
    unsubscribed: Boolean(contact.unsubscribed),
    created_at: contact.created_at || null,
  };
}

function normalizeConsentStatus(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

const OWN_CLIENT_MODES = new Set(['own', 'whatsapp', 'clients', 'client', 'personal']);
const DISALLOWED_SOURCE_RE =
  /public\s+forum|scraped|purchased|bought\s+list|not\s+verified|does\s+not\s+establish|no\s+consent|without\s+consent|not\s+opted/i;

function isOwnClientMode(input) {
  const mode = String(input?.mode ?? input?.basis ?? '').trim().toLowerCase();
  return OWN_CLIENT_MODES.has(mode);
}

function ownClientRecipient(input) {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email) || email.length > 320) {
    return { error: 'Enter a valid email address' };
  }
  const rawConsent = [
    input.consent_status,
    input.consentStatus,
    input.consent_source,
    input.consentSource,
    input.consent_evidence,
    input.consentEvidence,
  ]
    .map((value) => String(value ?? ''))
    .join(' ');
  if (DISALLOWED_SOURCE_RE.test(rawConsent)) {
    return { error: 'Public-forum, scraped, purchased or unverified contacts are not eligible' };
  }
  return {
    value: {
      email,
      first_name: cleanText(input.first_name ?? input.firstName, 80),
      company_name: cleanText(input.company_name ?? input.companyName ?? input.company, 140) || 'your business',
      consent_status: 'whatsapp_contact',
      consent_source: 'WhatsApp — client shared email',
      consent_date: '',
      consent_evidence: 'WhatsApp chat history with client (owner confirmed)',
    },
  };
}

function isOptedOut(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return false;
  if (/^(no\b|none\b|false\b|not\b)/.test(text) || text.includes('no opt-out') || text.includes('no opt out')) {
    return false;
  }
  return true;
}

function validateRecipient(input, rowLabel = 'recipient') {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email) || email.length > 320) {
    return { error: 'Enter a valid email address' };
  }
  const firstName = cleanText(input.first_name ?? input.firstName, 80);
  const companyName = cleanText(input.company_name ?? input.companyName ?? input.company, 140);
  if (!companyName) return { error: 'Company name is required' };

  const status = normalizeConsentStatus(input.consent_status ?? input.consentStatus ?? input.consent);
  if (!['opt_in', 'opted_in', 'confirmed_opt_in', 'yes'].includes(status)) {
    return { error: 'Consent status must be verified opt-in' };
  }

  const source = cleanText(input.consent_source ?? input.consentSource ?? input.source, 300);
  if (!source) return { error: 'Consent source is required' };
  if (/public\s+forum|scraped|purchased|bought\s+list/i.test(source)) {
    return { error: 'Public-forum, scraped or purchased sources are not eligible' };
  }

  const consentDate = cleanText(input.consent_date ?? input.consentDate ?? input.date, 60);
  if (!consentDate || Number.isNaN(Date.parse(consentDate))) {
    return { error: 'A valid consent date is required' };
  }

  const evidence = cleanText(input.consent_evidence ?? input.consentEvidence ?? input.evidence, 500);
  if (!evidence) return { error: 'Consent evidence reference is required' };
  if (/not\s+verified|does\s+not\s+establish|no\s+consent|without\s+consent|not\s+opted/i.test(evidence)) {
    return { error: 'Consent evidence is not sufficient' };
  }

  const unsubscribedAt = cleanText(
    input.unsubscribed_at ?? input.unsubscribedAt ?? input.opt_out_status ?? input.optOutStatus,
    120,
  );
  if (unsubscribedAt && isOptedOut(unsubscribedAt)) {
    return { error: 'Contact has opted out or is suppressed' };
  }

  return {
    value: {
      email,
      first_name: firstName,
      company_name: companyName,
      consent_status: 'opt_in',
      consent_source: source,
      consent_date: consentDate,
      consent_evidence: evidence,
    },
  };
}

function dbRowFromCsv(row, headers) {
  const record = {};
  for (let i = 0; i < headers.length; i += 1) {
    record[headers[i]] = row[i] ?? '';
  }
  return record;
}

function normalizeHeader(header) {
  return String(header ?? '')
    .toLowerCase()
    .replace(/^\ufeff/, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseCsv(text) {
  const source = String(text ?? '').replace(/^\ufeff/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const delimiter = ['\t', ';', ','].sort(
    (a, b) => firstLine.split(b).length - firstLine.split(a).length,
  )[0];
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

function csvRecipientFromRow(rawHeaders, row) {
  const record = dbRowFromCsv(row, rawHeaders);
  const normalized = {};
  for (const [key, value] of Object.entries(record)) {
    normalized[normalizeHeader(key)] = value;
  }
  const pick = (...keys) => {
    for (const key of keys) {
      if (normalized[key] !== undefined && String(normalized[key]).trim() !== '') {
        return normalized[key];
      }
    }
    return '';
  };
  return {
    email: pick('email', 'emailaddress', 'mail'),
    first_name: pick('firstname', 'first', 'name', 'contactname'),
    company_name: pick('companyname', 'company', 'businessname', 'business', 'organization'),
    consent_status: pick('consentstatus', 'consent', 'optinstatus', 'optin', 'permission'),
    consent_source: pick('consentsource', 'source', 'whereconsentcollected'),
    consent_date: pick('consentdate', 'daterecorded', 'date', 'optindate'),
    consent_evidence: pick('consentevidence', 'evidence', 'evidencereference', 'proof'),
    unsubscribed_at: pick('unsubscribedat', 'optoutstatus', 'optout', 'unsubscribed'),
  };
}

async function findContactInAudience(email, cfg) {
  const contacts = await resendListAll('/contacts', {}, cfg);
  return contacts.find((contact) => normalizeEmail(contact.email) === email) || null;
}

async function findMasterEmails(masterSegmentId, cfg) {
  const contacts = await batchContacts(masterSegmentId, cfg);
  return new Map(contacts.map((contact) => [normalizeEmail(contact.email), contact]));
}

async function openBatchForAdd(cfg, masterSegmentId, needed = 1) {
  const [segments, broadcasts] = await Promise.all([
    resendListAll('/segments', {}, cfg),
    resendListAll('/broadcasts', {}, cfg),
  ]);
  const batches = batchSegments(segments);
  const usedSegmentIds = new Set(
    broadcasts.map((broadcast) => broadcast.segment_id || broadcast.audience_id).filter(Boolean),
  );
  let sequence = nextBatchSequence(segments);
  let current = null;

  for (const segment of batches) {
    if (usedSegmentIds.has(segment.id)) continue;
    const contacts = await batchContacts(segment.id, cfg);
    if (contacts.length < cfg.batchSize) {
      current = {
        id: segment.id,
        name: segment.name,
        count: contacts.length,
        created: false,
      };
      break;
    }
  }

  if (!current) {
    current = { id: null, name: batchName(sequence), count: 0, created: true };
    sequence += 1;
  }

  const batchesNeeded = [];
  let filled = current.count;
  let open = current;
  for (let i = 0; i < needed; i += 1) {
    if (filled >= cfg.batchSize) {
      open = { id: null, name: batchName(sequence), count: 0, created: true };
      sequence += 1;
      filled = 0;
    }
    if (!open.id) {
      const created = await resend('POST', '/segments', { name: open.name }, cfg);
      open.id = created.id;
      open.created = true;
    }
    batchesNeeded.push({ id: open.id, name: open.name });
    filled += 1;
  }
  return batchesNeeded;
}

async function createOrAttachContact(recipient, masterSegmentId, batch, cfg, existing, alreadyInMaster) {
  const properties = {
    company_name: recipient.company_name,
    consent_status: recipient.consent_status,
    consent_source: recipient.consent_source,
    consent_date: recipient.consent_date,
    consent_evidence: recipient.consent_evidence,
  };

  if (existing) {
    if (existing.unsubscribed) {
      return { skipped: true, reason: 'Unsubscribed or suppressed' };
    }
    if (alreadyInMaster) {
      return { skipped: true, reason: 'Already in the audience' };
    }
    await resend(
      'PATCH',
      `/contacts/${encodeURIComponent(recipient.email)}`,
      { first_name: recipient.first_name || undefined, unsubscribed: false, properties },
      cfg,
    );
    await resend(
      'POST',
      `/contacts/${encodeURIComponent(recipient.email)}/segments/${masterSegmentId}`,
      undefined,
      cfg,
    );
    await resend(
      'POST',
      `/contacts/${encodeURIComponent(recipient.email)}/segments/${batch.id}`,
      undefined,
      cfg,
    );
    contactDetailCache.delete(normalizeEmail(recipient.email));
    return { skipped: false, email: recipient.email };
  }

  try {
    await resend(
      'POST',
      '/contacts',
      {
        email: recipient.email,
        first_name: recipient.first_name || undefined,
        unsubscribed: false,
        properties,
        segments: [{ id: masterSegmentId }, { id: batch.id }],
      },
      cfg,
    );
    contactDetailCache.delete(normalizeEmail(recipient.email));
    return { skipped: false, email: recipient.email };
  } catch (err) {
    if (/already exists/i.test(err.message)) {
      return { skipped: true, reason: 'Already in the audience' };
    }
    throw err;
  }
}

function settingsFromInput(input, cfg, requireConfirmation = false) {
  const template = resolveTemplate(input.template ?? input.templateId ?? input.preset);
  const fromName = cleanText(input.fromName || cfg.fromName, 100) || cfg.fromName;
  const fromEmail = normalizeEmail(input.fromEmail || cfg.fromEmail);
  if (!EMAIL_RE.test(fromEmail)) throw new HttpError(400, 'Enter a valid sender email');
  const fromDomain = fromEmail.split('@')[1];
  if (fromDomain !== cfg.allowedDomain) {
    throw new HttpError(400, `Sender email must use @${cfg.allowedDomain}`);
  }
  const replyTo = normalizeEmail(input.replyTo || cfg.replyTo);
  if (!EMAIL_RE.test(replyTo)) throw new HttpError(400, 'Enter a valid reply-to email');
  const postalAddress = cleanText(input.postalAddress || cfg.postalAddress, 240);
  if (!postalAddress) throw new HttpError(400, 'A business postal address is required for the footer');
  const subject = cleanText(input.subject, 160) || template.subject;
  if (!subject) throw new HttpError(400, 'Enter a valid subject');
  if (requireConfirmation && input.confirmSend !== true) {
    throw new HttpError(400, 'Confirm you have a documented basis to email these recipients before sending');
  }
  return {
    from: `${fromName} <${fromEmail}>`,
    fromName,
    fromEmail,
    replyTo,
    postalAddress,
    subject,
    template,
  };
}

function assertTemplateReady(template) {
  for (const placeholder of ['{{first_name}}', '{{company_name}}', '{{temi_email}}', '{{postal_address}}', '{{unsubscribe_url}}']) {
    if (!template.html.includes(placeholder) || !template.text.includes(placeholder)) {
      throw new HttpError(500, `Email template is missing ${placeholder}`);
    }
  }
}

function subjectWithSample(subject, firstName, companyName) {
  return String(subject || '')
    .replaceAll('{{first_name}}', firstName)
    .replaceAll('{{company_name}}', companyName)
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function buildBroadcastEmail(settings) {
  const template = settings.template;
  assertTemplateReady(template);
  let html = template.html
    .replaceAll('{{first_name}}', '{{{contact.first_name|there}}}')
    .replaceAll('{{company_name}}', '{{{contact.company_name}}}')
    .replaceAll('{{temi_email}}', escapeHtml(settings.replyTo))
    .replaceAll('{{postal_address}}', escapeHtml(settings.postalAddress))
    .replaceAll('{{unsubscribe_url}}', '{{{RESEND_UNSUBSCRIBE_URL}}}');

  let text = template.text
    .replace(/^Subject:.*\r?\n/, '')
    .replace(/^Preheader:.*\r?\n/, '')
    .replace(/^\r?\n/, '')
    .replaceAll('{{first_name}}', '{{{contact.first_name|there}}}')
    .replaceAll('{{company_name}}', '{{{contact.company_name}}}')
    .replaceAll('{{temi_email}}', settings.replyTo)
    .replaceAll('{{postal_address}}', settings.postalAddress)
    .replaceAll('{{unsubscribe_url}}', '{{{RESEND_UNSUBSCRIBE_URL}}}');

  for (const placeholder of ['{{first_name}}', '{{company_name}}', '{{temi_email}}', '{{postal_address}}', '{{unsubscribe_url}}']) {
    if (html.includes(placeholder) || text.includes(placeholder)) {
      throw new HttpError(500, `Unresolved template placeholder: ${placeholder}`);
    }
  }
  const subject = String(settings.subject || template.subject)
    .replaceAll('{{first_name}}', '{{{contact.first_name|there}}}')
    .replaceAll('{{company_name}}', '{{{contact.company_name}}}')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  return { html, text, subject };
}

function buildTestEmail(settings, recipient) {
  const mailto = `mailto:${settings.replyTo}?subject=${encodeURIComponent('Unsubscribe from Cyberville emails')}`;
  const { html, text, subject } = buildBroadcastEmail(settings);
  return {
    html: html
      .replaceAll('{{{contact.first_name|there}}}', 'Gideon')
      .replaceAll('{{{contact.company_name}}}', 'Your Business')
      .replaceAll('{{{RESEND_UNSUBSCRIBE_URL}}}', escapeHtml(mailto)),
    text: text
      .replaceAll('{{{contact.first_name|there}}}', 'Gideon')
      .replaceAll('{{{contact.company_name}}}', 'Your Business')
      .replaceAll('{{{RESEND_UNSUBSCRIBE_URL}}}', mailto),
    subject: subject
      .replaceAll('{{{contact.first_name|there}}}', 'Gideon')
      .replaceAll('{{{contact.company_name}}}', 'Your Business'),
    to: recipient,
  };
}

function unsubscribeToken(email, cfg) {
  const payload = Buffer.from(normalizeEmail(email)).toString('base64url');
  return `${payload}.${sign(payload, cfg.sessionSecret)}`;
}

function verifyUnsubscribeToken(token, cfg) {
  if (!cfg.sessionSecret) return null;
  const [payload, signature] = String(token || '').split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload, cfg.sessionSecret);
  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const email = normalizeEmail(Buffer.from(payload, 'base64url').toString('utf8'));
    return EMAIL_RE.test(email) ? email : null;
  } catch {
    return null;
  }
}

function unsubscribeUrlFor(email, cfg) {
  return `${cfg.publicBaseUrl}/api/mails?action=unsubscribe-link&token=${unsubscribeToken(email, cfg)}`;
}

function buildDirectEmail(settings, recipient, cfg) {
  const template = settings.template;
  assertTemplateReady(template);
  const firstName = recipient.first_name || 'there';
  const companyName = recipient.company_name || 'your business';
  const unsubscribeUrl = unsubscribeUrlFor(recipient.email, cfg);
  const html = template.html
    .replaceAll('{{first_name}}', escapeHtml(firstName))
    .replaceAll('{{company_name}}', escapeHtml(companyName))
    .replaceAll('{{temi_email}}', escapeHtml(settings.replyTo))
    .replaceAll('{{postal_address}}', escapeHtml(settings.postalAddress))
    .replaceAll('{{unsubscribe_url}}', escapeHtml(unsubscribeUrl));
  const text = template.text
    .replace(/^Subject:.*\r?\n/, '')
    .replace(/^Preheader:.*\r?\n/, '')
    .replace(/^\r?\n/, '')
    .replaceAll('{{first_name}}', firstName)
    .replaceAll('{{company_name}}', companyName)
    .replaceAll('{{temi_email}}', settings.replyTo)
    .replaceAll('{{postal_address}}', settings.postalAddress)
    .replaceAll('{{unsubscribe_url}}', unsubscribeUrl);
  for (const placeholder of ['{{first_name}}', '{{company_name}}', '{{temi_email}}', '{{postal_address}}', '{{unsubscribe_url}}']) {
    if (html.includes(placeholder) || text.includes(placeholder)) {
      throw new HttpError(500, `Unresolved template placeholder: ${placeholder}`);
    }
  }
  const subject = subjectWithSample(settings.subject || template.subject, firstName, companyName);
  return { html, text, unsubscribeUrl, subject };
}

async function sendSingle(input, cfg) {
  let recipient;
  const hasConsentDetails = Boolean(
    cleanText(input.consent_status ?? input.consentStatus, 40) ||
      cleanText(input.consent_source ?? input.consentSource, 300) ||
      cleanText(input.consent_evidence ?? input.consentEvidence, 500) ||
      cleanText(input.consent_date ?? input.consentDate, 60),
  );
  if (hasConsentDetails) {
    const { value, error } = validateRecipient(input);
    if (error) throw new HttpError(400, error);
    recipient = value;
  } else {
    const email = normalizeEmail(input.email);
    if (!EMAIL_RE.test(email) || email.length > 320) throw new HttpError(400, 'Enter a valid email address');
    const todayIso = new Date().toISOString().slice(0, 10);
    recipient = {
      email,
      first_name: cleanText(input.first_name ?? input.firstName, 80),
      company_name: cleanText(input.company_name ?? input.companyName ?? input.company, 140) || 'your business',
      consent_status: 'opt_in',
      consent_source: 'Direct request from recipient',
      consent_date: todayIso,
      consent_evidence: `Recipient asked Temi for this email; sent one-to-one via Mail Desk on ${todayIso}`,
    };
  }
  const settings = settingsFromInput(input, cfg, false);
  const { masterSegmentId } = await ensureProvisioned(cfg);

  const existing = await findContactInAudience(recipient.email, cfg);
  const properties = {
    company_name: recipient.company_name,
    consent_status: recipient.consent_status,
    consent_source: recipient.consent_source,
    consent_date: recipient.consent_date,
    consent_evidence: recipient.consent_evidence,
  };

  if (existing) {
    if (existing.unsubscribed) throw new HttpError(409, 'This email is unsubscribed or suppressed');
    const masterContacts = await batchContacts(masterSegmentId, cfg);
    const inMaster = masterContacts.some(
      (contact) => normalizeEmail(contact.email) === recipient.email,
    );
    const patch = {};
    if (recipient.first_name) patch.first_name = recipient.first_name;
    if (hasConsentDetails) patch.properties = properties;
    if (Object.keys(patch).length > 0) {
      await resend('PATCH', `/contacts/${encodeURIComponent(recipient.email)}`, patch, cfg);
    }
    if (!inMaster) {
      await resend(
        'POST',
        `/contacts/${encodeURIComponent(recipient.email)}/segments/${masterSegmentId}`,
        undefined,
        cfg,
      );
    }
    contactDetailCache.delete(recipient.email);
  } else {
    await resend(
      'POST',
      '/contacts',
      {
        email: recipient.email,
        first_name: recipient.first_name || undefined,
        unsubscribed: false,
        properties,
        segments: [{ id: masterSegmentId }],
      },
      cfg,
    );
  }

  const mail = buildDirectEmail(settings, recipient, cfg);
  const result = await resend(
    'POST',
    '/emails',
    {
      from: settings.from,
      to: [recipient.email],
      reply_to: settings.replyTo,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: {
        'List-Unsubscribe': `<${mail.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    },
    cfg,
    { idempotencyKey: `cyberville-single-${crypto.randomUUID()}` },
  );
  return { ok: true, id: result?.id || null, to: recipient.email };
}

function unsubscribePage(message, ok) {
  const title = ok ? 'You are unsubscribed' : 'Unsubscribe request failed';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>${title} · Cyberville</title>
<style>
  body { margin:0; min-height:100vh; display:grid; place-items:center; padding:24px; font-family:Archivo,Arial,Helvetica,sans-serif; color:#071426; background:radial-gradient(circle at 10% 5%, rgba(95,213,242,.28), transparent 26rem), #edf6fd; }
  .card { width:min(520px,100%); background:#fff; border:1px solid rgba(0,31,107,.1); border-radius:20px; padding:36px; box-shadow:0 18px 45px rgba(0,31,107,.1); text-align:center; }
  img { width:52px; height:52px; border-radius:14px; }
  h1 { margin:20px 0 10px; color:#001f6b; font-size:26px; letter-spacing:-.03em; }
  p { margin:0; color:#4a5c73; font-size:15px; line-height:1.65; }
  a { display:inline-block; margin-top:22px; color:#004fb3; font-weight:700; text-decoration:none; }
</style>
</head>
<body>
  <main class="card">
    <img src="https://www.cyberville.tech/assets/logo-mark.png" alt="Cyberville">
    <h1>${ok ? 'You are unsubscribed' : 'Something went wrong'}</h1>
    <p>${escapeHtml(message)}</p>
    <a href="https://www.cyberville.tech/">Back to Cyberville</a>
  </main>
</body>
</html>`;
}

async function handleUnsubscribeLink(req, res, cfg, token) {
  const email = verifyUnsubscribeToken(token, cfg);
  if (!email) {
    if (req.method === 'POST') return res.status(400).json({ ok: false, error: 'Invalid unsubscribe link' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(400).send(unsubscribePage('This unsubscribe link is invalid.', false));
  }
  try {
    const existing = await findContactInAudience(email, cfg);
    if (existing && !existing.unsubscribed) {
      await resend('PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true }, cfg);
      contactDetailCache.delete(email);
    }
    if (req.method === 'POST') return res.status(200).json({ ok: true, email });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(200).send(
      unsubscribePage('You will no longer receive marketing emails from Cyberville. Your request has been recorded.', true),
    );
  } catch (err) {
    console.error('[mails] unsubscribe failed:', err instanceof Error ? err.message : String(err));
    if (req.method === 'POST') return res.status(502).json({ ok: false, error: 'Could not process unsubscribe' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(502).send(
      unsubscribePage('We could not process your request right now. Please email enquires@cyberville.tech and we will remove you.', false),
    );
  }
}

async function contactDetails(contact, cfg) {
  const key = normalizeEmail(contact.email);
  const cached = contactDetailCache.get(key);
  if (cached && Date.now() - cached.at < 2 * 60 * 1000) return cached.value;
  try {
    const detail = await resend('GET', `/contacts/${encodeURIComponent(key)}`, undefined, cfg);
    contactDetailCache.set(key, { at: Date.now(), value: detail });
    return detail;
  } catch {
    return contact;
  }
}

async function listContacts(cfg) {
  const { masterSegmentId } = await ensureProvisioned(cfg);
  const contacts = await batchContacts(masterSegmentId, cfg);
  contacts.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const detailed = await mapLimit(contacts, 8, (contact) => contactDetails(contact, cfg));
  return {
    contacts: detailed.map((detail, index) =>
      serializeContact({
        ...detail,
        first_name: contacts[index].first_name || detail.first_name,
        unsubscribed: Boolean(contacts[index].unsubscribed),
      }),
    ),
    total: detailed.length,
  };
}

async function overview(cfg) {
  const { masterSegmentId } = await ensureProvisioned(cfg);
  const [segments, broadcasts, masterContacts] = await Promise.all([
    resendListAll('/segments', {}, cfg),
    resendListAll('/broadcasts', {}, cfg),
    batchContacts(masterSegmentId, cfg),
  ]);
  const bySegment = latestBroadcastsBySegment(broadcasts);
  const batches = batchSegments(segments);
  const batchData = await mapLimit(batches, 4, async (segment) => {
    const contacts = await batchContacts(segment.id, cfg);
    const broadcast = bySegment.get(segment.id) || null;
    const active = contacts.filter((contact) => !contact.unsubscribed).length;
    return {
      id: segment.id,
      name: segment.name,
      count: contacts.length,
      active,
      status: broadcast?.status || 'pending',
      broadcastId: broadcast?.id || null,
      scheduledAt: broadcast?.scheduled_at || null,
      sentAt: broadcast?.sent_at || null,
      createdAt: broadcast?.created_at || null,
    };
  });

  const sortedBatches = batchData
    .filter((batch) => batch.count > 0 || batch.broadcastId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const next = sortedBatches.find(
    (batch) => !CONSUMED_STATUSES.has(batch.status) && batch.active > 0,
  ) || null;
  const total = masterContacts.length;
  const unsubscribed = masterContacts.filter((contact) => contact.unsubscribed).length;
  const recentBroadcasts = [...broadcasts]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 25)
    .map((broadcast) => ({
      id: broadcast.id,
      name: broadcast.name || 'Broadcast',
      status: broadcast.status || 'unknown',
      segmentId: broadcast.segment_id || broadcast.audience_id || null,
      createdAt: broadcast.created_at || null,
      scheduledAt: broadcast.scheduled_at || null,
      sentAt: broadcast.sent_at || null,
    }));

  return {
    totals: {
      total,
      subscribed: total - unsubscribed,
      unsubscribed,
      pendingRecipients: sortedBatches
        .filter((batch) => !CONSUMED_STATUSES.has(batch.status))
        .reduce((sum, batch) => sum + batch.active, 0),
      batchSize: cfg.batchSize,
    },
    batches: sortedBatches,
    nextBatch: next,
    recentBroadcasts,
  };
}

async function addContact(input, cfg) {
  const ownMode = isOwnClientMode(input);
  if (ownMode && input.attestation !== true) {
    throw new HttpError(400, 'Confirm this client sent you their email on WhatsApp or in chat and you have the conversation');
  }
  const { value, error } = ownMode ? ownClientRecipient(input) : validateRecipient(input);
  if (error) throw new HttpError(400, error);
  const { masterSegmentId } = await ensureProvisioned(cfg);

  const [existing, masterContacts] = await Promise.all([
    findContactInAudience(value.email, cfg),
    batchContacts(masterSegmentId, cfg),
  ]);
  const alreadyInMaster = masterContacts.some(
    (contact) => normalizeEmail(contact.email) === value.email,
  );
  if (existing?.unsubscribed) throw new HttpError(409, 'This email is unsubscribed or suppressed');
  if (alreadyInMaster) throw new HttpError(409, 'This email is already in the audience');

  const [batch] = await openBatchForAdd(cfg, masterSegmentId, 1);
  const result = await createOrAttachContact(
    value,
    masterSegmentId,
    batch,
    cfg,
    existing,
    alreadyInMaster,
  );
  if (result.skipped) throw new HttpError(409, result.reason);
  return { ok: true, contact: value.email, batch: { id: batch.id, name: batch.name } };
}

async function importContacts(input, cfg) {
  const csv = String(input.csv ?? '');
  if (!csv.trim()) throw new HttpError(400, 'Paste or upload a CSV file first');
  if (csv.length > 2 * 1024 * 1024) throw new HttpError(413, 'CSV is too large');

  const rows = parseCsv(csv);
  if (rows.length < 2) throw new HttpError(400, 'CSV must include at least one recipient');
  if (rows.length > 501) throw new HttpError(400, 'Import up to 500 recipients at a time');
  const ownMode = isOwnClientMode(input);
  if (ownMode && input.attestation !== true) {
    throw new HttpError(400, 'Confirm these are your own clients who sent you their email on WhatsApp or in chat');
  }
  let rawHeaders = rows[0].map((cell) => cell.trim());
  let dataRows = rows.slice(1);
  let hasHeader = true;
  if (ownMode) {
    const normalizedHeaders = rawHeaders.map(normalizeHeader);
    const hasEmailHeader = normalizedHeaders.some((header) => ['email', 'emailaddress', 'mail'].includes(header));
    const firstCell = String(rows[0][0] ?? '').trim();
    if (!hasEmailHeader && (rows[0].length === 1 || EMAIL_RE.test(normalizeEmail(firstCell)))) {
      rawHeaders = ['email'];
      dataRows = rows;
      hasHeader = false;
    }
  }
  if (dataRows.length === 0) throw new HttpError(400, 'CSV must include at least one recipient');
  if (dataRows.length > 500) throw new HttpError(400, 'Import up to 500 recipients at a time');
  const seen = new Set();
  const valid = [];
  const errors = [];

  for (let index = 0; index < dataRows.length; index += 1) {
    const rowNumber = hasHeader ? index + 2 : index + 1;
    const raw = csvRecipientFromRow(rawHeaders, dataRows[index]);
    const { value, error } = ownMode
      ? ownClientRecipient(raw)
      : validateRecipient(raw, `row ${rowNumber}`);
    if (error) {
      errors.push({ row: rowNumber, email: normalizeEmail(raw.email), reason: error });
      continue;
    }
    if (seen.has(value.email)) {
      errors.push({ row: rowNumber, email: value.email, reason: 'Duplicate row in CSV' });
      continue;
    }
    seen.add(value.email);
    valid.push({ row: rowNumber, value });
  }

  if (valid.length === 0) {
    return {
      totalRows: dataRows.length,
      mode: ownMode ? 'whatsapp' : 'consent',
      accepted: 0,
      skipped: 0,
      rejected: errors.length,
      errors,
    };
  }

  const { masterSegmentId } = await ensureProvisioned(cfg);
  const [existingContacts, masterContacts] = await Promise.all([
    resendListAll('/contacts', {}, cfg),
    batchContacts(masterSegmentId, cfg),
  ]);
  const existingByEmail = new Map(existingContacts.map((contact) => [normalizeEmail(contact.email), contact]));
  const masterEmails = new Set(masterContacts.map((contact) => normalizeEmail(contact.email)));

  const eligible = [];
  let skipped = 0;
  for (const item of valid) {
    const existing = existingByEmail.get(item.value.email);
    if (existing?.unsubscribed) {
      errors.push({ row: item.row, email: item.value.email, reason: 'Unsubscribed or suppressed' });
      skipped += 1;
      continue;
    }
    if (existing && masterEmails.has(item.value.email)) {
      errors.push({ row: item.row, email: item.value.email, reason: 'Already in the audience' });
      skipped += 1;
      continue;
    }
    eligible.push(item);
  }

  if (eligible.length === 0) {
    return {
      totalRows: dataRows.length,
      mode: ownMode ? 'whatsapp' : 'consent',
      accepted: 0,
      skipped,
      rejected: errors.length,
      errors,
    };
  }

  const assignments = await openBatchForAdd(cfg, masterSegmentId, eligible.length);
  let accepted = 0;
  const results = await mapLimit(eligible, 6, async (item, index) => {
    try {
      const result = await createOrAttachContact(
        item.value,
        masterSegmentId,
        assignments[index],
        cfg,
        existingByEmail.get(item.value.email) || null,
        masterEmails.has(item.value.email),
      );
      if (result.skipped) {
        return { row: item.row, email: item.value.email, reason: result.reason, skipped: true };
      }
      return { row: item.row, email: item.value.email, ok: true };
    } catch (err) {
      return {
        row: item.row,
        email: item.value.email,
        reason: err instanceof HttpError ? err.message : 'Resend could not add this contact',
        failed: true,
      };
    }
  });

  for (const result of results) {
    if (result.ok) accepted += 1;
    else {
      errors.push({ row: result.row, email: result.email, reason: result.reason });
      skipped += 1;
    }
  }
  errors.sort((a, b) => a.row - b.row);
  return {
    totalRows: dataRows.length,
    mode: ownMode ? 'whatsapp' : 'consent',
    accepted,
    skipped,
    rejected: errors.length,
    errors: errors.slice(0, 100),
  };
}

async function unsubscribeContact(input, cfg) {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address');
  const existing = await findContactInAudience(email, cfg);
  if (!existing) throw new HttpError(404, 'Contact not found in Resend');
  await resend('PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true }, cfg);
  contactDetailCache.delete(email);
  return { ok: true, email };
}

async function sendTestEmail(input, cfg) {
  const recipient = normalizeEmail(input.to);
  if (!EMAIL_RE.test(recipient)) throw new HttpError(400, 'Enter a valid test recipient email');
  const settings = settingsFromInput(input, cfg);
  const mail = buildTestEmail(settings, recipient);
  const result = await resend(
    'POST',
    '/emails',
    {
      from: settings.from,
      to: [recipient],
      reply_to: settings.replyTo,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: {
        'List-Unsubscribe': `<mailto:${settings.replyTo}?subject=${encodeURIComponent('Unsubscribe from Cyberville emails')}>`,
      },
    },
    cfg,
  );
  return { ok: true, id: result?.id || null, to: recipient };
}

async function sendBatch(input, cfg) {
  const settings = settingsFromInput(input, cfg, true);
  const scheduledAtInput = input.scheduledAt ? String(input.scheduledAt).trim() : '';
  let scheduledAt = null;
  if (scheduledAtInput) {
    const date = new Date(scheduledAtInput);
    if (Number.isNaN(date.getTime())) throw new HttpError(400, 'Enter a valid schedule date and time');
    if (date.getTime() < Date.now() + 60 * 1000) {
      throw new HttpError(400, 'Scheduled time must be at least one minute in the future');
    }
    scheduledAt = date.toISOString();
  }

  const { masterSegmentId } = await ensureProvisioned(cfg);
  const [segments, broadcasts] = await Promise.all([
    resendListAll('/segments', {}, cfg),
    resendListAll('/broadcasts', {}, cfg),
  ]);
  const bySegment = latestBroadcastsBySegment(broadcasts);
  const batches = batchSegments(segments);

  let chosen = null;
  for (const segment of batches) {
    const existingBroadcast = bySegment.get(segment.id);
    if (existingBroadcast && CONSUMED_STATUSES.has(existingBroadcast.status)) continue;
    const contacts = await batchContacts(segment.id, cfg);
    const active = contacts.filter((contact) => !contact.unsubscribed).length;
    if (active > 0) {
      chosen = { segment, active, existingBroadcast };
      break;
    }
  }
  if (!chosen) throw new HttpError(409, 'There are no pending recipients to send to');

  if (chosen.existingBroadcast?.status === 'draft') {
    await resend('DELETE', `/broadcasts/${chosen.existingBroadcast.id}`, undefined, cfg);
  }

  const mail = buildBroadcastEmail(settings);
  const payload = {
    segment_id: chosen.segment.id,
    from: settings.from,
    reply_to: settings.replyTo,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    name: `${chosen.segment.name} · ${settings.template.name}`,
    send: true,
  };
  if (scheduledAt) payload.scheduled_at = scheduledAt;

  const created = await resend('POST', '/broadcasts', payload, cfg);
  return {
    ok: true,
    broadcastId: created?.id || null,
    batch: chosen.segment.name,
    recipients: chosen.active,
    scheduledAt,
    masterSegmentId,
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const cfg = getConfig();
  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const action = (url.searchParams.get('action') || '').trim();
  const method = req.method || 'GET';

  try {
    if (method === 'GET' && action === 'session') {
      return res.status(200).json({
        authenticated: verifySession(req, cfg),
        config: verifySession(req, cfg) ? publicConfig(cfg) : null,
      });
    }

    if (method === 'POST' && action === 'logout') {
      res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
      return res.status(200).json({ ok: true });
    }

    if (method === 'POST' && action === 'login') {
      if (!cfg.sessionSecret || (!cfg.pin && !cfg.pinHash)) {
        throw new HttpError(503, 'Mail desk authentication is not configured');
      }
      const ip = clientIp(req);
      if (!checkLoginAllowed(ip)) {
        throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
      }
      const body = parseBody(req);
      const pin = String(body.pin ?? '').trim();
      if (!pin || !verifyPin(pin, cfg)) {
        recordLoginFailure(ip);
        throw new HttpError(401, 'Incorrect PIN');
      }
      loginAttempts.delete(ip);
      res.setHeader('Set-Cookie', sessionCookie(req, createSession(cfg.sessionSecret), SESSION_TTL_SECONDS));
      return res.status(200).json({ ok: true });
    }

    if ((method === 'GET' || method === 'POST') && action === 'unsubscribe-link') {
      return handleUnsubscribeLink(req, res, cfg, url.searchParams.get('token') || '');
    }

    if (!verifySession(req, cfg)) throw new HttpError(401, 'Not authenticated');

    if (method === 'GET' && action === 'overview') {
      return res.status(200).json(await overview(cfg));
    }
    if (method === 'GET' && action === 'contacts') {
      return res.status(200).json(await listContacts(cfg));
    }
    if (method === 'POST' && action === 'add-contact') {
      return res.status(200).json(await addContact(parseBody(req), cfg));
    }
    if (method === 'POST' && action === 'import-contacts') {
      return res.status(200).json(await importContacts(parseBody(req), cfg));
    }
    if (method === 'POST' && action === 'unsubscribe') {
      return res.status(200).json(await unsubscribeContact(parseBody(req), cfg));
    }
    if (method === 'POST' && action === 'test-email') {
      return res.status(200).json(await sendTestEmail(parseBody(req), cfg));
    }
    if (method === 'POST' && action === 'send-batch') {
      return res.status(200).json(await sendBatch(parseBody(req), cfg));
    }
    if (method === 'POST' && action === 'send-single') {
      return res.status(200).json(await sendSingle(parseBody(req), cfg));
    }

    throw new HttpError(404, 'Unknown action');
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof HttpError && err.expose ? err.message : 'Server error';
    if (status >= 500) {
      console.error(`[mails] ${action} failed:`, err instanceof Error ? err.message : String(err));
    }
    return res.status(status).json({ error: message });
  }
};
