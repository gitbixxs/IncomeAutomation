const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const WORKFLOWS_DIR = path.join(__dirname, '..', 'workflows');

function uuid() {
  return crypto.randomUUID();
}

function writeWorkflow(fileName, workflow) {
  const filePath = path.join(WORKFLOWS_DIR, fileName);
  fs.writeFileSync(filePath, JSON.stringify(workflow, null, 2) + '\n', 'utf8');
  return filePath;
}

function connect(from, to, index = 0) {
  return { node: to, type: 'main', index };
}

function buildConnections(edges) {
  const out = {};
  for (const [from, to, index = 0] of edges) {
    if (!out[from]) out[from] = { main: [[]] };
    out[from].main[0].push(connect(from, to, index));
  }
  return out;
}

function workflow(name, nodes, edges) {
  return {
    name,
    active: false,
    isArchived: false,
    settings: {
      executionOrder: 'v1',
      availableInMCP: true,
      binaryMode: 'separate',
    },
    nodes,
    connections: buildConnections(edges),
    pinData: {},
    meta: {
      templateCredsSetupCompleted: true,
    },
  };
}

function scheduleNode(name, expression, position) {
  return {
    parameters: {
      rule: {
        interval: [
          {
            field: 'cronExpression',
            expression,
          },
        ],
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.scheduleTrigger',
    typeVersion: 1.3,
    position,
  };
}

function setNode(name, assignments, position) {
  return {
    parameters: {
      assignments: {
        assignments: assignments.map((item) => ({
          id: item.id || item.name,
          name: item.name,
          value: item.value,
          type: item.type,
        })),
      },
      includeOtherFields: true,
      options: {
        dotNotation: true,
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.set',
    typeVersion: 3.4,
    position,
  };
}

function codeNode(name, jsCode, position, extra = {}) {
  const { parameters: extraParameters = {}, ...rest } = extra;

  return {
    parameters: {
      jsCode,
      ...extraParameters,
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position,
    ...rest,
  };
}

function baserowGetNode(name, tableIdExpr, position, extraOptions = {}) {
  return {
    parameters: {
      authentication: 'databaseToken',
      tableId: tableIdExpr,
      returnAll: true,
      additionalOptions: extraOptions,
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.baserow',
    typeVersion: 1.1,
    position,
    alwaysOutputData: true,
  };
}

function baserowCreateNode(name, tableIdExpr, fieldValues, position) {
  return {
    parameters: {
      authentication: 'databaseToken',
      operation: 'create',
      tableId: tableIdExpr,
      fieldsUi: {
        fieldValues,
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.baserow',
    typeVersion: 1.1,
    position,
  };
}

function baserowUpdateNode(name, tableIdExpr, rowIdExpr, fieldValues, position) {
  return {
    parameters: {
      authentication: 'databaseToken',
      operation: 'update',
      tableId: tableIdExpr,
      rowId: rowIdExpr,
      fieldsUi: {
        fieldValues,
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.baserow',
    typeVersion: 1.1,
    position,
  };
}

function baserowDeleteNode(name, tableIdExpr, rowIdExpr, position) {
  return {
    parameters: {
      authentication: 'databaseToken',
      operation: 'delete',
      tableId: tableIdExpr,
      rowId: rowIdExpr,
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.baserow',
    typeVersion: 1.1,
    position,
  };
}

function splitOutNode(name, sourceField, destinationFieldName, position) {
  return {
    parameters: {
      fieldToSplitOut: sourceField,
      include: 'allOtherFields',
      options: {
        destinationFieldName,
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.splitOut',
    typeVersion: 1,
    position,
  };
}

function arrayToItemsNode(name, sourceField, destinationFieldName, position) {
  const jsCode = `const rows = Array.isArray($json["${sourceField}"]) ? $json["${sourceField}"] : [];
return rows
  .filter((row) => row && typeof row === 'object')
  .map((row) => ({ json: { ${destinationFieldName}: row } }));`;

  return codeNode(name, jsCode, position);
}

function httpGetTextNode(name, urlExpr, position, timeoutExpr) {
  return {
    parameters: {
      url: urlExpr,
      options: {
        response: {
          response: {
            neverError: true,
            responseFormat: 'text',
          },
        },
        timeout: timeoutExpr,
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.4,
    position,
    alwaysOutputData: true,
  };
}

function httpJsonNode(name, urlExpr, jsonBodyExpr, position, timeoutExpr) {
  return {
    parameters: {
      method: 'POST',
      url: urlExpr,
      authentication: 'genericCredentialType',
      genericAuthType: 'httpBearerAuth',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          {
            name: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: jsonBodyExpr,
      options: {
        timeout: timeoutExpr,
      },
    },
    id: uuid(),
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
    alwaysOutputData: true,
  };
}

const ingestCandidatesCode = String.raw`const nowIso = new Date().toISOString();

function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function normalizeWhitespace(s) {
  return toStr(s).replace(/\s+/g, ' ').trim();
}

function normDomain(hostname) {
  const h = toStr(hostname).toLowerCase();
  return h.startsWith('www.') ? h.slice(4) : h;
}

function stripQueryAndHash(u) {
  return String(u || '').split('#')[0].split('?')[0];
}

function canonicalizeUrl(u) {
  const value = ensureProtocol(stripQueryAndHash(u));
  if (!value) return '';
  const withoutTrailingSlash = value.replace(/\/+$/, '');
  return withoutTrailingSlash || value;
}

function ensureProtocol(u) {
  const value = toStr(u);
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return 'https://' + value;
  return '';
}

function extractDomainFromUrl(u) {
  const s = canonicalizeUrl(u);
  if (!s) return '';
  const withoutProtocol = s.replace(/^https?:\/\//i, '');
  const hostname = withoutProtocol.split('/')[0].split('?')[0].split('#')[0].trim();
  if (!hostname || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(hostname)) return '';
  return normDomain(hostname);
}

function safeTitle(rawTitle, domain) {
  const clean = normalizeWhitespace(rawTitle);
  if (clean) return clean.slice(0, 180);
  return domain;
}

function extractFirstUrlFromText(text) {
  const match = String(text || '').match(/https?:\/\/[^\s<>"')]+/i);
  return match ? match[0] : '';
}

function extractFirstDomainFromText(text) {
  const match = String(text || '').match(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)+)(\/[^\s<>"')]*)?\b/i);
  if (!match) return '';
  const candidate = toStr(match[0]);
  if (!candidate || candidate.includes('@')) return '';
  return ensureProtocol(candidate);
}

function pickSourceUrl(hit) {
  const direct = [
    hit.url,
    hit.story_url,
    hit?.story?.url,
    hit?._highlightResult?.url?.value,
    hit?._highlightResult?.story_url?.value,
    extractFirstUrlFromText(hit.story_text),
    extractFirstUrlFromText(hit.comment_text),
    extractFirstDomainFromText(hit.story_text),
    extractFirstDomainFromText(hit.comment_text),
  ];

  for (const value of direct) {
    const normalized = canonicalizeUrl(value);
    const domain = extractDomainFromUrl(normalized);
    if (normalized && domain && !/news\.ycombinator\.com$/i.test(domain)) {
      return normalized;
    }
  }

  return '';
}

const cfg = $('Config').item.json || {};
const maxItems = Number(cfg.maxItems || 50) || 50;
const hnRoot = $('HN Algolia').item.json || {};
const rawHits = Array.isArray(hnRoot.hits)
  ? hnRoot.hits
  : hnRoot.body && Array.isArray(hnRoot.body.hits)
    ? hnRoot.body.hits
    : [];
const hits = rawHits.slice(0, maxItems);
const existing = $items('Get Existing Candidates').map((item) => item.json);

const existingByCandidateId = new Map();
for (const row of existing) {
  const key = toStr(row['Candidate ID']);
  if (key) existingByCandidateId.set(key, row);
}

const candidatesCreate = [];
const candidatesUpdate = [];
const seenCandidateIds = new Set();

for (const hit of hits) {
  const sourceUrl = pickSourceUrl(hit);
  const website = canonicalizeUrl(sourceUrl);
  const domain = extractDomainFromUrl(website);
  if (!website || !domain) continue;

  const candidateId = domain + ':' + website;
  if (seenCandidateIds.has(candidateId)) continue;
  seenCandidateIds.add(candidateId);

  const title = safeTitle(
    hit.title || hit.story_title || hit?._highlightResult?.title?.value,
    domain
  );
  const sourceText = normalizeWhitespace(
    hit.story_text || hit.comment_text || hit.story_title || hit.title || ''
  );
  const score = Number(hit.points || 0) + Number(hit.num_comments || 0) * 2;
  const existingRow = existingByCandidateId.get(candidateId);

  const baseRow = {
    'Candidate ID': candidateId,
    'Tool Name (raw)': title,
    'Website URL (raw)': website,
    'Domain (normalized)': domain,
    Source: 'hn',
    'Source URL': sourceUrl,
    'Source Text': sourceText || title,
    'Source Author': toStr(hit.author),
    'Source Created At': toStr(hit.created_at || nowIso),
    'Engagement Likes': '',
    'Engagement Views': '',
    'Engagement Comments': toStr(hit.num_comments),
    'Engagement Shares': '',
    'Trend Score': String(score),
    'First Seen': existingRow ? toStr(existingRow['First Seen'] || nowIso) : nowIso,
    'Last Seen': nowIso,
    Status: existingRow ? toStr(existingRow.Status || 'new') : 'new',
    'Validation Notes': toStr(existingRow && existingRow['Validation Notes']),
    'Canonical Website URL': existingRow ? toStr(existingRow['Canonical Website URL'] || website) : website,
    'Tool Master (link)': toStr(existingRow && existingRow['Tool Master (link)']),
    'Reject Reason': toStr(existingRow && existingRow['Reject Reason']),
    'Raw Payload (json)': JSON.stringify(hit),
  };

  if (!existingRow) {
    candidatesCreate.push(baseRow);
  } else if (existingRow.id != null) {
    candidatesUpdate.push({
      rowId: existingRow.id,
      ...baseRow,
    });
  }
}

return [{
  json: {
    candidates_create: candidatesCreate,
    candidates_update: candidatesUpdate,
    stats: {
      hits: hits.length,
      create: candidatesCreate.length,
      update: candidatesUpdate.length,
    },
  },
}];`;

const screeningPrepareCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

const cfg = $('Config').item.json || {};
const maxCandidates = Number(cfg.maxCandidatesPerRun || 50) || 50;
const rows = $items('Get Candidate Rows').map((item) => item.json);

const eligible = rows
  .filter((row) => {
    const status = toStr(row.Status).toLowerCase();
    return !status || ['new', 'manual_review', 'needs_screening', 'screened_manual'].includes(status);
  })
  .slice(0, maxCandidates)
  .map((row) => ({
    json: {
      rowId: row.id,
      candidateId: toStr(row['Candidate ID']),
      toolNameRaw: toStr(row['Tool Name (raw)']),
      url: toStr(row['Canonical Website URL'] || row['Website URL (raw)']),
      domain: toStr(row['Domain (normalized)']),
      sourceText: toStr(row['Source Text']),
      existingStatus: toStr(row.Status),
      existingNotes: toStr(row['Validation Notes']),
    },
  }));

return eligible;`;

const screeningScoreCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function htmlDecode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function stripHtml(s) {
  return htmlDecode(String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function absoluteUrl(base, maybeUrl) {
  const raw = toStr(maybeUrl);
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) {
    try {
      return new URL(base).protocol + raw;
    } catch {
      return 'https:' + raw;
    }
  }
  if (raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) return '';
  try {
    return new URL(raw, base).toString();
  } catch {
    return '';
  }
}

function pickLinks(html, baseUrl) {
  const links = [];
  const regex = /href\s*=\s*["']([^"']+)["']/gi;
  let match;
  while ((match = regex.exec(String(html || '')))) {
    const abs = absoluteUrl(baseUrl, match[1]);
    if (abs) links.push(abs);
  }
  return Array.from(new Set(links));
}

function firstMatchingUrl(urls, patterns) {
  for (const url of urls) {
    const lower = url.toLowerCase();
    if (patterns.some((pattern) => lower.includes(pattern))) {
      return url;
    }
  }
  return '';
}

function guessCategory(text) {
  const s = String(text || '').toLowerCase();
  if (/video|avatar|subtitle/.test(s)) return 'AI Video';
  if (/copy|write|writer|content/.test(s)) return 'AI Writing';
  if (/seo|keyword|rank/.test(s)) return 'AI SEO';
  if (/voice|speech|audio|transcrib/.test(s)) return 'AI Voice';
  if (/design|image|logo|photo/.test(s)) return 'AI Design';
  if (/automat|workflow|agent|integration/.test(s)) return 'AI Automatisierung';
  if (/productivity|meeting|notion|calendar/.test(s)) return 'AI Produktivität';
  return 'General';
}

function cleanToolName(rawTitle, domain, title) {
  const source = toStr(rawTitle || title || domain)
    .replace(/^(show|ask|tell|launch)\s+hn\s*:\s*/i, '')
    .replace(/\s+\|\s+.+$/, '')
    .replace(/\s+-\s+.+$/, '')
    .trim();
  if (!source) return domain;
  if (source.length > 70) {
    return source.split(/\s+/).slice(0, 6).join(' ');
  }
  return source;
}

const inputs = $items('Prepare Screening Queue');
const responses = $input.all();

return responses.map((responseItem, index) => {
  const input = (inputs[index] && inputs[index].json) || {};
  const response = responseItem.json || {};
  const html = toStr(response.body || response.data || response.response || response);
  const text = stripHtml(html).slice(0, 4000);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i);
  const title = toStr(titleMatch && titleMatch[1]);
  const metaDescription = toStr(metaMatch && metaMatch[1]);
  const links = pickLinks(html, input.url || '');
  const pricingUrl = firstMatchingUrl(links, ['/pricing', '/prices', '/plans', '/preise']);
  const featuresUrl = firstMatchingUrl(links, ['/features', '/product', '/solutions', '/platform', '/use-cases']);
  const affiliateProgramUrl = firstMatchingUrl(links, ['/affiliate', '/affiliates', '/partner', '/partners', '/referral']);
  const langMatch = html.match(/<html[^>]+lang=["']([a-z-]+)["']/i);
  const langDetected = toStr(langMatch && langMatch[1]) || (/\b(der|die|das|und|mit|für|preise)\b/i.test(text) ? 'de' : 'en');
  const dachRelevance = /\.(de|at|ch)\b/i.test(input.url || '') || /\beuro\b|\bdeutsch\b|\bdach\b/i.test(text)
    ? 'high'
    : /\beu\b|\beurope\b/i.test(text)
      ? 'medium'
      : 'low';
  const reachable = html.length > 100 && !/access denied|temporarily unavailable|error 403|error 404/i.test(text);
  const commercialFit = pricingUrl ? 'high' : /free tool|open source|github/i.test(text) ? 'medium' : 'low';
  const researchPriority = Math.max(
    0,
    (pricingUrl ? 35 : 10) +
    (affiliateProgramUrl ? 25 : 0) +
    (reachable ? 20 : -30) +
    (commercialFit === 'high' ? 15 : commercialFit === 'medium' ? 5 : -15) +
    (dachRelevance === 'high' ? 10 : dachRelevance === 'medium' ? 5 : 0)
  );
  const categoryGuess = guessCategory(text + ' ' + title + ' ' + metaDescription);
  const cleanName = cleanToolName(input.toolNameRaw || input.sourceText, input.domain, title);

  let verdict = 'screened_keep';
  let rejectReason = '';
  if (!reachable) {
    verdict = 'screened_reject';
    rejectReason = 'Website nicht erreichbar oder liefert keinen brauchbaren HTML-Inhalt.';
  } else if (commercialFit === 'low' && !pricingUrl) {
    verdict = 'screened_manual';
    rejectReason = 'Kommerzieller Fit unklar, keine Pricing-Seite erkannt.';
  }

  const screening = {
    cleanToolName: cleanName,
    title,
    metaDescription,
    canonicalWebsiteUrl: toStr(input.url),
    langDetected,
    dachRelevance,
    pricingUrl,
    featuresUrl,
    affiliateProgramUrl,
    commercialFit,
    researchPriority,
    categoryGuess,
    verdict,
    screenedAt: new Date().toISOString(),
  };

  return {
    json: {
      rowId: input.rowId,
      status: verdict,
      cleanToolName: cleanName,
      canonicalWebsiteUrl: toStr(input.url),
      finalUrl: toStr(input.url),
      websiteReachable: reachable ? 'yes' : 'no',
      httpStatus: reachable ? '200' : '',
      langDetected,
      dachRelevance,
      hasPricingPage: pricingUrl ? 'yes' : 'no',
      pricingUrl,
      hasFeaturesPage: featuresUrl ? 'yes' : 'no',
      featuresUrl,
      hasAffiliateProgramHint: affiliateProgramUrl ? 'yes' : 'no',
      affiliateProgramUrl,
      commercialFit,
      categoryGuess,
      duplicateKey: toStr(input.domain).toLowerCase(),
      candidateVerdict: verdict === 'screened_keep' ? 'keep' : verdict === 'screened_reject' ? 'reject' : 'manual_review',
      researchPriority: String(researchPriority),
      screenedAt: screening.screenedAt,
      validationNotes: JSON.stringify(screening),
      rejectReason,
    },
  };
});`;

const buildMasterRowsCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function slugify(s) {
  return toStr(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'tool';
}

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(String(value || ''));
  } catch {
    return fallback;
  }
}

function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const cfg = $('Config').item.json || {};
const maxPromotions = Number(cfg.maxPromotions || 50) || 50;
const candidates = $items('Get Eligible Candidates').map((item) => item.json);
const masterRows = $items('Get Tools Master').map((item) => item.json);

const masterByDomain = new Map();
const masterBySlug = new Map();
for (const row of masterRows) {
  const domain = toStr(row.Domain).toLowerCase();
  const slug = toStr(row['Tool Slug']).toLowerCase();
  if (domain) masterByDomain.set(domain, row);
  if (slug) masterBySlug.set(slug, row);
}

const eligible = candidates
  .filter((row) => toStr(row.Status).toLowerCase() === 'screened_keep')
  .sort((a, b) => {
    const aa = safeJsonParse(rowNotes(a), {});
    const bb = safeJsonParse(rowNotes(b), {});
    return toNum(bb.researchPriority || b['Trend Score']) - toNum(aa.researchPriority || a['Trend Score']);
  })
  .slice(0, maxPromotions);

function rowNotes(row) {
  return toStr(row['Validation Notes']);
}

const toolsCreate = [];
const toolsUpdate = [];
const promotedCandidates = [];

for (const candidate of eligible) {
  const screening = safeJsonParse(candidate['Validation Notes'], {});
  const name = toStr(screening.cleanToolName || candidate['Tool Name (raw)'] || candidate['Domain (normalized)']);
  const slug = slugify(name);
  const domain = toStr(candidate['Domain (normalized)']);
  const existingRow = masterByDomain.get(domain.toLowerCase()) || masterBySlug.get(slug.toLowerCase());
  const researchPriority = toNum(screening.researchPriority || candidate['Trend Score']);
  const autoApprove = toStr(screening.commercialFit) === 'high' && researchPriority >= 60;

  const existingNotes = safeJsonParse(existingRow && existingRow.Notes, {});
  const notes = {
    screening,
    migration: {
      source: 'tool_master_builder_v2',
      updatedAt: new Date().toISOString(),
    },
    previousNotes: existingNotes,
  };

  const baseRow = {
    'Tool Name': name,
    'Tool Slug': slug,
    'Website URL': toStr(candidate['Canonical Website URL'] || candidate['Website URL (raw)']),
    Domain: domain,
    Category: toStr(screening.categoryGuess || 'General'),
    'Short Description': existingRow ? toStr(existingRow['Short Description']) : '',
    Pricing: existingRow ? toStr(existingRow.Pricing) : '',
    'Free Plan': existingRow ? toStr(existingRow['Free Plan'] || 'unknown') : 'unknown',
    Status: existingRow ? toStr(existingRow.Status || (autoApprove ? 'approved' : 'screened')) : (autoApprove ? 'approved' : 'screened'),
    'Priority Score': String(Math.max(researchPriority, toNum(existingRow && existingRow['Priority Score']))),
    'First Seen': existingRow ? toStr(existingRow['First Seen'] || candidate['First Seen']) : toStr(candidate['First Seen']),
    'Last Seen': toStr(candidate['Last Seen']),
    'Sources Count': existingRow ? String(Math.max(1, toNum(existingRow['Sources Count']) + 1)) : '1',
    'Top Source URL': toStr(candidate['Source URL']),
    'Affiliate URL': existingRow ? toStr(existingRow['Affiliate URL']) : '',
    'Affiliate Program URL': existingRow ? toStr(existingRow['Affiliate Program URL'] || screening.affiliateProgramUrl || '') : toStr(screening.affiliateProgramUrl || ''),
    'Affiliate Program Name': existingRow ? toStr(existingRow['Affiliate Program Name']) : '',
    Commission: existingRow ? toStr(existingRow.Commission) : '',
    'Target URL': existingRow ? toStr(existingRow['Target URL']) : '',
    'Internal Landing URL': existingRow ? toStr(existingRow['Internal Landing URL']) : '',
    'Default Landing Type': existingRow ? toStr(existingRow['Default Landing Type'] || 'toolfinder') : 'toolfinder',
    'UTM Campaign': existingRow ? toStr(existingRow['UTM Campaign']) : '',
    'Clicks 7d': existingRow ? toStr(existingRow['Clicks 7d'] || '0') : '0',
    'Clicks 30d': existingRow ? toStr(existingRow['Clicks 30d'] || '0') : '0',
    'Research Status': existingRow ? toStr(existingRow['Research Status'] || 'pending') : 'pending',
    'Profile Completeness': existingRow ? toStr(existingRow['Profile Completeness'] || '0') : '0',
    'Queue Ready': existingRow ? toStr(existingRow['Queue Ready'] || 'no') : 'no',
    'Pricing Source URL': existingRow ? toStr(existingRow['Pricing Source URL'] || screening.pricingUrl || '') : toStr(screening.pricingUrl || ''),
    'Features Source URL': existingRow ? toStr(existingRow['Features Source URL'] || screening.featuresUrl || '') : toStr(screening.featuresUrl || ''),
    'Research Sources': existingRow ? toStr(existingRow['Research Sources']) : '',
    'Last Enriched At': existingRow ? toStr(existingRow['Last Enriched At']) : '',
    'Key Features': existingRow ? toStr(existingRow['Key Features']) : '',
    Pros: existingRow ? toStr(existingRow.Pros) : '',
    Cons: existingRow ? toStr(existingRow.Cons) : '',
    'Target Audience': existingRow ? toStr(existingRow['Target Audience']) : '',
    Alternatives: existingRow ? toStr(existingRow.Alternatives) : '',
    Rating: existingRow ? toStr(existingRow.Rating) : '',
    Notes: JSON.stringify(notes),
  };

  if (!existingRow) {
    toolsCreate.push(baseRow);
  } else {
    toolsUpdate.push({
      rowId: existingRow.id,
      ...baseRow,
    });
  }

  promotedCandidates.push({
    rowId: candidate.id,
    status: 'promoted',
    toolMasterLink: name,
  });
}

return [{
  json: {
    tools_create: toolsCreate,
    tools_update: toolsUpdate,
    promoted_candidates: promotedCandidates,
  },
}];`;

const enrichmentPrepareCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(String(value || ''));
  } catch {
    return fallback;
  }
}

const cfg = $('Config').item.json || {};
const maxItems = Number(cfg.maxItems || 20) || 20;
const rows = $items('Get Tools Master').map((item) => item.json);

const eligible = rows
  .filter((row) => {
    const status = toStr(row.Status).toLowerCase();
    if (status !== 'approved') return false;
    return toStr(row['Research Status']).toLowerCase() !== 'complete';
  })
  .slice(0, maxItems)
  .map((row) => {
    const notes = safeJsonParse(row.Notes, {});
    const screening = notes.screening || {};
    return {
      json: {
        rowId: row.id,
        status: toStr(row.Status),
        toolName: toStr(row['Tool Name']),
        websiteUrl: toStr(row['Website URL']),
        category: toStr(row.Category || 'General'),
        notes,
        existingAffiliateUrl: toStr(row['Affiliate URL']),
        existingAffiliateProgramUrl: toStr(row['Affiliate Program URL']),
        existingAffiliateProgramName: toStr(row['Affiliate Program Name']),
        existingCommission: toStr(row.Commission),
        existingPrice: toStr(row.Pricing),
        existingFreePlan: toStr(row['Free Plan']),
        existingKeyFeatures: toStr(row['Key Features']),
        existingPros: toStr(row.Pros),
        existingCons: toStr(row.Cons),
        existingTargetAudience: toStr(row['Target Audience']),
        existingAlternatives: toStr(row.Alternatives),
        existingRating: toStr(row.Rating),
        pricingUrl: toStr(row['Pricing Source URL'] || screening.pricingUrl),
        featuresUrl: toStr(row['Features Source URL'] || screening.featuresUrl),
        affiliateProgramUrl: toStr(row['Affiliate Program URL'] || screening.affiliateProgramUrl),
      },
    };
  });

return eligible;`;

const discoverPagesCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function absoluteUrl(base, maybeUrl) {
  const raw = toStr(maybeUrl);
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) {
    try {
      return new URL(base).protocol + raw;
    } catch {
      return 'https:' + raw;
    }
  }
  if (raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) return '';
  try {
    return new URL(raw, base).toString();
  } catch {
    return '';
  }
}

function pickLinks(html, baseUrl) {
  const links = [];
  const regex = /href\s*=\s*["']([^"']+)["']/gi;
  let match;
  while ((match = regex.exec(String(html || '')))) {
    const abs = absoluteUrl(baseUrl, match[1]);
    if (abs) links.push(abs);
  }
  return Array.from(new Set(links));
}

function firstMatchingUrl(urls, patterns) {
  for (const url of urls) {
    const lower = url.toLowerCase();
    if (patterns.some((pattern) => lower.includes(pattern))) {
      return url;
    }
  }
  return '';
}

const html = toStr($json.body || $json.data || $json.response || $json);
const links = pickLinks(html, $json.websiteUrl || '');

return {
  rowId: $json.rowId,
  status: $json.status,
  toolName: $json.toolName,
  websiteUrl: $json.websiteUrl,
  category: $json.category,
  notes: $json.notes,
  homepageHtml: html,
  pricingUrl: $json.pricingUrl || firstMatchingUrl(links, ['/pricing', '/prices', '/plans', '/preise']) || $json.websiteUrl,
  featuresUrl: $json.featuresUrl || firstMatchingUrl(links, ['/features', '/product', '/solutions', '/platform', '/use-cases']) || $json.websiteUrl,
  affiliateProgramUrl: $json.affiliateProgramUrl || firstMatchingUrl(links, ['/affiliate', '/affiliates', '/partner', '/partners', '/referral']) || $json.websiteUrl,
};`;

const buildResearchRequestCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function stripHtml(s) {
  return String(s || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clip(text, max) {
  const s = toStr(text);
  if (s.length <= max) return s;
  return s.slice(0, max);
}

const base = $('Discover Pages').item.json || {};
const homepageHtml = base.homepageHtml || '';
const pricingHtml = toStr($('Fetch Pricing Page').item.json.body || $('Fetch Pricing Page').item.json.data || $('Fetch Pricing Page').item.json.response || $('Fetch Pricing Page').item.json);
const featuresHtml = toStr($('Fetch Features Page').item.json.body || $('Fetch Features Page').item.json.data || $('Fetch Features Page').item.json.response || $('Fetch Features Page').item.json);
const affiliateHtml = toStr($('Fetch Affiliate Page').item.json.body || $('Fetch Affiliate Page').item.json.data || $('Fetch Affiliate Page').item.json.response || $('Fetch Affiliate Page').item.json);

const homepageText = clip(stripHtml(homepageHtml), 5000);
const pricingText = clip(stripHtml(pricingHtml), 4000);
const featuresText = clip(stripHtml(featuresHtml), 4000);
const affiliateText = clip(stripHtml(affiliateHtml), 3000);

const system = 'Du bist ein datenorientierter KI-Tool-Researcher. Nutze nur den gelieferten Seiteninhalt. Wenn Informationen nicht belegt sind, gib leere Strings zurück und erfinde nichts.';

const user = [
  'TOOL: ' + base.toolName,
  'KATEGORIE: ' + base.category,
  'WEBSITE: ' + base.websiteUrl,
  'PRICING-URL: ' + base.pricingUrl,
  'FEATURES-URL: ' + base.featuresUrl,
  'AFFILIATE-PROGRAM-URL: ' + base.affiliateProgramUrl,
  '',
  'HOMEPAGE-TEXT:',
  homepageText,
  '',
  'PRICING-TEXT:',
  pricingText,
  '',
  'FEATURES-TEXT:',
  featuresText,
  '',
  'AFFILIATE-TEXT:',
  affiliateText,
  '',
  'Gib ausschliesslich ein JSON-Objekt mit diesen Feldern zurueck:',
  '{',
  '  "summary": "string",',
  '  "affiliateUrl": "string",',
  '  "affiliateProgramUrl": "string",',
  '  "affiliateProgramName": "string",',
  '  "commission": "string",',
  '  "price": "string",',
  '  "freePlan": "yes|no|unknown",',
  '  "keyFeatures": "string",',
  '  "pros": "string",',
  '  "cons": "string",',
  '  "targetAudience": "string",',
  '  "alternatives": "string",',
  '  "rating": "string"',
  '}',
].join('\n');

return {
  rowId: base.rowId,
  status: base.status,
  toolName: base.toolName,
  websiteUrl: base.websiteUrl,
  category: base.category,
  notes: base.notes,
  pricingUrl: base.pricingUrl,
  featuresUrl: base.featuresUrl,
  affiliateProgramUrl: base.affiliateProgramUrl,
  request: {
    model: 'Qwen/Qwen2.5-72B-Instruct',
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    max_tokens: 900,
    temperature: 0.1,
  },
};`;

const parseResearchProfileCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(String(value || ''));
  } catch {
    return fallback;
  }
}

function extractJsonBlock(text) {
  const s = toStr(text);
  if (!s) return '';
  const fenced = s.match(/\`\`\`(?:json)?\s*([\s\S]*?)\`\`\`/i);
  if (fenced) return fenced[1].trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start !== -1 && end > start) return s.slice(start, end + 1);
  return '';
}

function meaningful(v) {
  const s = toStr(v).toLowerCase();
  return !!s && !['unknown', 'unbekannt', 'n/a', '?'].includes(s) && !s.startsWith('noch keine');
}

const ctx = $('Build Research Request').item.json || {};
const rawContent = $json?.choices?.[0]?.message?.content || '';
const parsed = safeJsonParse(extractJsonBlock(rawContent), {});

const mergedResearch = {
  affiliateUrl: toStr(parsed.affiliateUrl || ctx.existingAffiliateUrl || ''),
  affiliateProgramUrl: toStr(parsed.affiliateProgramUrl || ctx.affiliateProgramUrl || ctx.existingAffiliateProgramUrl || ''),
  affiliateProgramName: toStr(parsed.affiliateProgramName || ctx.existingAffiliateProgramName || ''),
  commission: toStr(parsed.commission || ctx.existingCommission || ''),
  price: toStr(parsed.price || ctx.existingPrice || ''),
  freePlan: toStr(parsed.freePlan || ctx.existingFreePlan || 'unknown'),
  keyFeatures: toStr(parsed.keyFeatures || ctx.existingKeyFeatures || ''),
  pros: toStr(parsed.pros || ctx.existingPros || ''),
  cons: toStr(parsed.cons || ctx.existingCons || ''),
  targetAudience: toStr(parsed.targetAudience || ctx.existingTargetAudience || ''),
  alternatives: toStr(parsed.alternatives || ctx.existingAlternatives || ''),
  rating: toStr(parsed.rating || ctx.existingRating || ''),
  pricingSourceUrl: toStr(ctx.pricingUrl || ''),
  featuresSourceUrl: toStr(ctx.featuresUrl || ''),
  researchSources: Array.from(new Set([ctx.websiteUrl, ctx.pricingUrl, ctx.featuresUrl, ctx.affiliateProgramUrl].filter(Boolean))).join('|'),
  lastEnrichedAt: new Date().toISOString(),
};

let completeness = 0;
if (meaningful(mergedResearch.affiliateUrl) || meaningful(ctx.websiteUrl)) completeness += 10;
if (meaningful(mergedResearch.price)) completeness += 15;
if (meaningful(mergedResearch.keyFeatures)) completeness += 20;
if (meaningful(mergedResearch.pros)) completeness += 10;
if (meaningful(mergedResearch.cons)) completeness += 10;
if (meaningful(mergedResearch.targetAudience)) completeness += 10;
if (meaningful(mergedResearch.alternatives)) completeness += 10;
if (meaningful(mergedResearch.rating)) completeness += 5;
if (meaningful(mergedResearch.commission)) completeness += 5;
if (meaningful(mergedResearch.pricingSourceUrl) || meaningful(mergedResearch.featuresSourceUrl)) completeness += 5;

mergedResearch.profileCompleteness = completeness;
mergedResearch.researchStatus = completeness >= 80 ? 'complete' : completeness >= 45 ? 'partial' : 'failed';
mergedResearch.queueReady =
  completeness >= 80 &&
  meaningful(mergedResearch.keyFeatures) &&
  meaningful(mergedResearch.pros) &&
  meaningful(mergedResearch.cons) &&
  meaningful(mergedResearch.targetAudience) &&
  meaningful(mergedResearch.alternatives);

return {
  rowId: ctx.rowId,
  status: ctx.status,
  shortDescription: toStr(parsed.summary || ''),
  pricing: mergedResearch.price,
  freePlan: mergedResearch.freePlan || 'unknown',
  affiliateUrl: mergedResearch.affiliateUrl,
  affiliateProgramUrl: mergedResearch.affiliateProgramUrl,
  affiliateProgramName: mergedResearch.affiliateProgramName,
  commission: mergedResearch.commission,
  researchStatus: mergedResearch.researchStatus,
  profileCompleteness: String(mergedResearch.profileCompleteness),
  queueReady: mergedResearch.queueReady ? 'yes' : 'no',
  pricingSourceUrl: mergedResearch.pricingSourceUrl,
  featuresSourceUrl: mergedResearch.featuresSourceUrl,
  researchSources: mergedResearch.researchSources,
  lastEnrichedAt: mergedResearch.lastEnrichedAt,
  keyFeatures: mergedResearch.keyFeatures,
  pros: mergedResearch.pros,
  cons: mergedResearch.cons,
  targetAudience: mergedResearch.targetAudience,
  alternatives: mergedResearch.alternatives,
  rating: mergedResearch.rating,
  notesJson: JSON.stringify({
    screening: (ctx.notes || {}).screening || {},
    enrichmentMeta: {
      updatedAt: mergedResearch.lastEnrichedAt,
      completeness: mergedResearch.profileCompleteness,
    },
  }),
};`;

const buildQueueRowsCode = String.raw`function toStr(v) {
  return String(v == null ? '' : v).trim();
}

function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const cfg = $('Config').item.json || {};
const maxTools = Number(cfg.maxToolsInQueue || 50) || 50;
const minPriorityScore = Number(cfg.minPriorityScore || 35) || 35;
const masterRows = $items('Get Tools Master').map((item) => item.json);
const existingTools = $items('Get Existing Tools').map((item) => item.json);
const existingKeywords = $items('Get Existing Keywords').map((item) => item.json);

const existingToolsById2 = new Map();
const existingToolsByName = new Map();
for (const row of existingTools) {
  const id2 = toStr(row['id 2']).toLowerCase();
  const name = toStr(row.Name).toLowerCase();
  if (id2) existingToolsById2.set(id2, row);
  if (name) existingToolsByName.set(name, row);
}

const existingKeywordSet = new Set(
  existingKeywords.map((row) => toStr(row.Keyword).toLowerCase())
);

const eligible = masterRows
  .map((row) => ({
      row,
      priority: toNum(row['Priority Score']),
      clicks30d: toNum(row['Clicks 30d']),
      clicks7d: toNum(row['Clicks 7d']),
  }))
  .filter((entry) => {
    const status = toStr(entry.row.Status).toLowerCase();
    return status === 'approved' &&
      entry.priority >= minPriorityScore &&
      toStr(entry.row['Research Status']).toLowerCase() === 'complete' &&
      toStr(entry.row['Queue Ready']).toLowerCase() === 'yes';
  })
  .sort((a, b) =>
    b.priority - a.priority ||
    b.clicks30d - a.clicks30d ||
    b.clicks7d - a.clicks7d ||
    toStr(a.row['Tool Name']).localeCompare(toStr(b.row['Tool Name']), 'de')
  )
  .slice(0, maxTools);

const selectedKeys = new Set();
const toolsCreate = [];
const toolsUpdate = [];
const keywordsCreate = [];

for (const entry of eligible) {
  const row = entry.row;
  const id2 = toStr(row['Tool Slug']) || toStr(row['Tool Name']).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const name = toStr(row['Tool Name']);
  const keyword = (name + ' Review').trim();
  const existingTool = existingToolsById2.get(id2.toLowerCase()) || existingToolsByName.get(name.toLowerCase());
  const base = {
    'id 2': id2,
    Name: name,
    Category: toStr(row.Category || 'General'),
    Website: toStr(row['Website URL']),
    'Affiliate Link': toStr(row['Affiliate URL'] || row['Website URL']),
    Commission: toStr(row.Commission || ''),
    Price: toStr(row.Pricing || ''),
    'Key Features': toStr(row['Key Features'] || row['Short Description'] || ''),
    Pros: toStr(row.Pros || ''),
    Cons: toStr(row.Cons || ''),
    Rating: toStr(row.Rating || ''),
    Status: existingTool ? toStr(existingTool.Status || 'Ready') : 'Ready',
    'Target Audience': toStr(row['Target Audience'] || ''),
    Alternatives: toStr(row.Alternatives || ''),
    'Video Duration': existingTool ? toStr(existingTool['Video Duration'] || '30') : '30',
    'Published Date': existingTool ? toStr(existingTool['Published Date'] || 'nicht veröffentlicht') : 'nicht veröffentlicht',
  };

  selectedKeys.add(id2.toLowerCase());
  selectedKeys.add(name.toLowerCase());

  if (!existingTool) {
    toolsCreate.push(base);
  } else {
    const compareFields = ['Name', 'Category', 'Website', 'Affiliate Link', 'Commission', 'Price', 'Key Features', 'Pros', 'Cons', 'Rating', 'Target Audience', 'Alternatives', 'Video Duration', 'Published Date'];
    const changed = compareFields.some((field) => toStr(existingTool[field]) !== toStr(base[field]));
    if (changed) {
      toolsUpdate.push({
        rowId: existingTool.id,
        ...base,
      });
    }
  }

  if (!existingKeywordSet.has(keyword.toLowerCase())) {
    keywordsCreate.push({
      Keyword: keyword,
      'Tool Name': name,
      'Article Type': 'Review',
      Volume: '',
      Difficulty: '',
      Priority: String(entry.priority),
      Status: 'Ready',
      'Published URL': '',
      'Published Date': '',
    });
    existingKeywordSet.add(keyword.toLowerCase());
  }
}

const obsoleteTools = existingTools
  .filter((row) => {
    const status = toStr(row.Status).toLowerCase();
    if (status === 'published') return false;
    const id2 = toStr(row['id 2']).toLowerCase();
    const name = toStr(row.Name).toLowerCase();
    return !selectedKeys.has(id2) && !selectedKeys.has(name);
  })
  .map((row) => ({ rowId: row.id }));

return [{
  json: {
    tools_create: toolsCreate,
    tools_update: toolsUpdate,
    obsolete_tools: obsoleteTools,
    keywords_create: keywordsCreate,
  },
}];`;

function createCandidateIngestWorkflow() {
  const nodes = [
    scheduleNode('Schedule', '0 0 1,7,13,19 * * *', [-960, 160]),
    setNode('Config', [
      { name: 'toolCandidatesTableId', value: '478', type: 'string' },
      { name: 'maxItems', value: 50, type: 'number' },
      { name: 'hnQuery', value: 'ai', type: 'string' },
    ], [-720, 160]),
    {
      parameters: {
        url: 'https://hn.algolia.com/api/v1/search_by_date',
        sendQuery: true,
        queryParameters: {
          parameters: [
            { name: 'query', value: '={{ $node["Config"].json.hnQuery }}' },
            { name: 'tags', value: 'show_hn' },
            { name: 'hitsPerPage', value: '={{ $node["Config"].json.maxItems }}' },
          ],
        },
        options: {
          timeout: 60000,
        },
      },
      id: uuid(),
      name: 'HN Algolia',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.4,
      position: [-480, 160],
      alwaysOutputData: true,
    },
    baserowGetNode('Get Existing Candidates', '={{ $node["Config"].json.toolCandidatesTableId }}', [-240, 160]),
    codeNode('Build Candidate Rows', ingestCandidatesCode, [0, 160]),
    arrayToItemsNode('Split Candidate Creates', 'candidates_create', 'candidate', [240, 64]),
    arrayToItemsNode('Split Candidate Updates', 'candidates_update', 'candidateUpdate', [240, 256]),
    baserowCreateNode('Create Candidate', '={{ $node["Config"].json.toolCandidatesTableId }}', [
      { fieldId: 4492, fieldValue: '={{ $json.candidate["Candidate ID"] }}' },
      { fieldId: 4493, fieldValue: '={{ $json.candidate["Tool Name (raw)"] }}' },
      { fieldId: 4495, fieldValue: '={{ $json.candidate["Website URL (raw)"] }}' },
      { fieldId: 4498, fieldValue: '={{ $json.candidate["Domain (normalized)"] }}' },
      { fieldId: 4499, fieldValue: '={{ $json.candidate.Source }}' },
      { fieldId: 4500, fieldValue: '={{ $json.candidate["Source URL"] }}' },
      { fieldId: 4501, fieldValue: '={{ $json.candidate["Source Text"] }}' },
      { fieldId: 4502, fieldValue: '={{ $json.candidate["Source Author"] }}' },
      { fieldId: 4503, fieldValue: '={{ $json.candidate["Source Created At"] }}' },
      { fieldId: 4504, fieldValue: '={{ $json.candidate["Engagement Likes"] }}' },
      { fieldId: 4505, fieldValue: '={{ $json.candidate["Engagement Views"] }}' },
      { fieldId: 4506, fieldValue: '={{ $json.candidate["Engagement Comments"] }}' },
      { fieldId: 4507, fieldValue: '={{ $json.candidate["Engagement Shares"] }}' },
      { fieldId: 4508, fieldValue: '={{ $json.candidate["Trend Score"] }}' },
      { fieldId: 4525, fieldValue: '={{ $json.candidate["First Seen"] }}' },
      { fieldId: 4526, fieldValue: '={{ $json.candidate["Last Seen"] }}' },
      { fieldId: 4527, fieldValue: '={{ $json.candidate.Status }}' },
      { fieldId: 4528, fieldValue: '={{ $json.candidate["Validation Notes"] }}' },
      { fieldId: 4496, fieldValue: '={{ $json.candidate["Canonical Website URL"] }}' },
      { fieldId: 4529, fieldValue: '={{ $json.candidate["Tool Master (link)"] }}' },
      { fieldId: 4530, fieldValue: '={{ $json.candidate["Reject Reason"] }}' },
      { fieldId: 4531, fieldValue: '={{ $json.candidate["Raw Payload (json)"] }}' },
    ], [480, 64]),
    baserowUpdateNode('Update Candidate', '={{ $node["Config"].json.toolCandidatesTableId }}', '={{ $json.candidateUpdate.rowId }}', [
      { fieldId: 4493, fieldValue: '={{ $json.candidateUpdate["Tool Name (raw)"] }}' },
      { fieldId: 4495, fieldValue: '={{ $json.candidateUpdate["Website URL (raw)"] }}' },
      { fieldId: 4498, fieldValue: '={{ $json.candidateUpdate["Domain (normalized)"] }}' },
      { fieldId: 4499, fieldValue: '={{ $json.candidateUpdate.Source }}' },
      { fieldId: 4500, fieldValue: '={{ $json.candidateUpdate["Source URL"] }}' },
      { fieldId: 4501, fieldValue: '={{ $json.candidateUpdate["Source Text"] }}' },
      { fieldId: 4502, fieldValue: '={{ $json.candidateUpdate["Source Author"] }}' },
      { fieldId: 4503, fieldValue: '={{ $json.candidateUpdate["Source Created At"] }}' },
      { fieldId: 4506, fieldValue: '={{ $json.candidateUpdate["Engagement Comments"] }}' },
      { fieldId: 4508, fieldValue: '={{ $json.candidateUpdate["Trend Score"] }}' },
      { fieldId: 4526, fieldValue: '={{ $json.candidateUpdate["Last Seen"] }}' },
      { fieldId: 4531, fieldValue: '={{ $json.candidateUpdate["Raw Payload (json)"] }}' },
    ], [480, 256]),
  ];

  const edges = [
    ['Schedule', 'Config'],
    ['Config', 'HN Algolia'],
    ['HN Algolia', 'Get Existing Candidates'],
    ['Get Existing Candidates', 'Build Candidate Rows'],
    ['Build Candidate Rows', 'Split Candidate Creates'],
    ['Build Candidate Rows', 'Split Candidate Updates'],
    ['Split Candidate Creates', 'Create Candidate'],
    ['Split Candidate Updates', 'Update Candidate'],
  ];

  return workflow('🛰️ Tool Candidates Ingest HN v2', nodes, edges);
}

function createCandidateScreeningWorkflow() {
  const nodes = [
    scheduleNode('Schedule', '0 30 */2 * * *', [-720, 160]),
    setNode('Config', [
      { name: 'toolCandidatesTableId', value: '478', type: 'string' },
      { name: 'maxCandidatesPerRun', value: 50, type: 'number' },
      { name: 'requestTimeout', value: 20000, type: 'number' },
    ], [-480, 160]),
    baserowGetNode('Get Candidate Rows', '={{ $node["Config"].json.toolCandidatesTableId }}', [-240, 160]),
    codeNode('Prepare Screening Queue', screeningPrepareCode, [0, 160], {
      parameters: {
        mode: 'runOnceForAllItems',
      },
    }),
    httpGetTextNode('Fetch Homepage', '={{ $json.url }}', [240, 160], '={{ $("Config").first().json.requestTimeout }}'),
    codeNode('Score Candidate', screeningScoreCode, [480, 160], {
      parameters: {
        mode: 'runOnceForAllItems',
      },
    }),
    baserowUpdateNode('Update Candidate Screening', '={{ $node["Config"].json.toolCandidatesTableId }}', '={{ $json.rowId }}', [
      { fieldId: 4494, fieldValue: '={{ $json.cleanToolName }}' },
      { fieldId: 4496, fieldValue: '={{ $json.canonicalWebsiteUrl }}' },
      { fieldId: 4497, fieldValue: '={{ $json.finalUrl }}' },
      { fieldId: 4509, fieldValue: '={{ $json.websiteReachable }}' },
      { fieldId: 4510, fieldValue: '={{ $json.httpStatus }}' },
      { fieldId: 4511, fieldValue: '={{ $json.langDetected }}' },
      { fieldId: 4512, fieldValue: '={{ $json.dachRelevance }}' },
      { fieldId: 4513, fieldValue: '={{ $json.hasPricingPage }}' },
      { fieldId: 4514, fieldValue: '={{ $json.pricingUrl }}' },
      { fieldId: 4515, fieldValue: '={{ $json.hasFeaturesPage }}' },
      { fieldId: 4516, fieldValue: '={{ $json.featuresUrl }}' },
      { fieldId: 4517, fieldValue: '={{ $json.hasAffiliateProgramHint }}' },
      { fieldId: 4518, fieldValue: '={{ $json.affiliateProgramUrl }}' },
      { fieldId: 4519, fieldValue: '={{ $json.commercialFit }}' },
      { fieldId: 4520, fieldValue: '={{ $json.categoryGuess }}' },
      { fieldId: 4521, fieldValue: '={{ $json.duplicateKey }}' },
      { fieldId: 4522, fieldValue: '={{ $json.candidateVerdict }}' },
      { fieldId: 4523, fieldValue: '={{ $json.researchPriority }}' },
      { fieldId: 4524, fieldValue: '={{ $json.screenedAt }}' },
      { fieldId: 4527, fieldValue: '={{ $json.status }}' },
      { fieldId: 4528, fieldValue: '={{ $json.validationNotes }}' },
      { fieldId: 4530, fieldValue: '={{ $json.rejectReason }}' },
    ], [720, 160]),
  ];

  const edges = [
    ['Schedule', 'Config'],
    ['Config', 'Get Candidate Rows'],
    ['Get Candidate Rows', 'Prepare Screening Queue'],
    ['Prepare Screening Queue', 'Fetch Homepage'],
    ['Fetch Homepage', 'Score Candidate'],
    ['Score Candidate', 'Update Candidate Screening'],
  ];

  return workflow('🧪 Tool Candidates Screening v1', nodes, edges);
}

function createToolMasterBuilderWorkflow() {
  const nodes = [
    scheduleNode('Schedule', '0 15 */3 * * *', [-720, 192]),
    setNode('Config', [
      { name: 'toolCandidatesTableId', value: '478', type: 'string' },
      { name: 'toolsMasterTableId', value: '479', type: 'string' },
      { name: 'maxPromotions', value: 50, type: 'number' },
    ], [-480, 192]),
    baserowGetNode('Get Eligible Candidates', '={{ $node["Config"].json.toolCandidatesTableId }}', [-240, 96]),
    baserowGetNode('Get Tools Master', '={{ $node["Config"].json.toolsMasterTableId }}', [-240, 288]),
    codeNode('Build Master Rows', buildMasterRowsCode, [0, 192]),
    splitOutNode('Split Tools Create', 'tools_create', 'tool', [240, 64]),
    splitOutNode('Split Tools Update', 'tools_update', 'toolUpdate', [240, 192]),
    splitOutNode('Split Promoted Candidates', 'promoted_candidates', 'candidatePromotion', [240, 320]),
    baserowCreateNode('Create Tool Master', '={{ $node["Config"].json.toolsMasterTableId }}', [
      { fieldId: 4532, fieldValue: '={{ $json.tool["Tool Name"] }}' },
      { fieldId: 4533, fieldValue: '={{ $json.tool["Tool Slug"] }}' },
      { fieldId: 4534, fieldValue: '={{ $json.tool["Website URL"] }}' },
      { fieldId: 4535, fieldValue: '={{ $json.tool.Domain }}' },
      { fieldId: 4536, fieldValue: '={{ $json.tool.Category }}' },
      { fieldId: 4537, fieldValue: '={{ $json.tool["Short Description"] }}' },
      { fieldId: 4538, fieldValue: '={{ $json.tool.Pricing }}' },
      { fieldId: 4539, fieldValue: '={{ $json.tool["Free Plan"] }}' },
      { fieldId: 4540, fieldValue: '={{ $json.tool.Status }}' },
      { fieldId: 4541, fieldValue: '={{ $json.tool["Priority Score"] }}' },
      { fieldId: 4542, fieldValue: '={{ $json.tool["First Seen"] }}' },
      { fieldId: 4543, fieldValue: '={{ $json.tool["Last Seen"] }}' },
      { fieldId: 4544, fieldValue: '={{ $json.tool["Sources Count"] }}' },
      { fieldId: 4545, fieldValue: '={{ $json.tool["Top Source URL"] }}' },
      { fieldId: 4546, fieldValue: '={{ $json.tool["Affiliate URL"] }}' },
      { fieldId: 4547, fieldValue: '={{ $json.tool["Affiliate Program URL"] }}' },
      { fieldId: 4548, fieldValue: '={{ $json.tool["Affiliate Program Name"] }}' },
      { fieldId: 4549, fieldValue: '={{ $json.tool.Commission }}' },
      { fieldId: 4550, fieldValue: '={{ $json.tool["Target URL"] }}' },
      { fieldId: 4551, fieldValue: '={{ $json.tool["Internal Landing URL"] }}' },
      { fieldId: 4552, fieldValue: '={{ $json.tool["Default Landing Type"] }}' },
      { fieldId: 4553, fieldValue: '={{ $json.tool["UTM Campaign"] }}' },
      { fieldId: 4554, fieldValue: '={{ $json.tool["Clicks 7d"] }}' },
      { fieldId: 4555, fieldValue: '={{ $json.tool["Clicks 30d"] }}' },
      { fieldId: 4556, fieldValue: '={{ $json.tool["Research Status"] }}' },
      { fieldId: 4557, fieldValue: '={{ $json.tool["Profile Completeness"] }}' },
      { fieldId: 4558, fieldValue: '={{ $json.tool["Queue Ready"] }}' },
      { fieldId: 4559, fieldValue: '={{ $json.tool["Pricing Source URL"] }}' },
      { fieldId: 4560, fieldValue: '={{ $json.tool["Features Source URL"] }}' },
      { fieldId: 4561, fieldValue: '={{ $json.tool["Research Sources"] }}' },
      { fieldId: 4562, fieldValue: '={{ $json.tool["Last Enriched At"] }}' },
      { fieldId: 4563, fieldValue: '={{ $json.tool["Key Features"] }}' },
      { fieldId: 4564, fieldValue: '={{ $json.tool.Pros }}' },
      { fieldId: 4565, fieldValue: '={{ $json.tool.Cons }}' },
      { fieldId: 4566, fieldValue: '={{ $json.tool["Target Audience"] }}' },
      { fieldId: 4567, fieldValue: '={{ $json.tool.Alternatives }}' },
      { fieldId: 4568, fieldValue: '={{ $json.tool.Rating }}' },
      { fieldId: 4569, fieldValue: '={{ $json.tool.Notes }}' },
    ], [480, 64]),
    baserowUpdateNode('Update Tool Master', '={{ $node["Config"].json.toolsMasterTableId }}', '={{ $json.toolUpdate.rowId }}', [
      { fieldId: 4532, fieldValue: '={{ $json.toolUpdate["Tool Name"] }}' },
      { fieldId: 4533, fieldValue: '={{ $json.toolUpdate["Tool Slug"] }}' },
      { fieldId: 4534, fieldValue: '={{ $json.toolUpdate["Website URL"] }}' },
      { fieldId: 4535, fieldValue: '={{ $json.toolUpdate.Domain }}' },
      { fieldId: 4536, fieldValue: '={{ $json.toolUpdate.Category }}' },
      { fieldId: 4537, fieldValue: '={{ $json.toolUpdate["Short Description"] }}' },
      { fieldId: 4538, fieldValue: '={{ $json.toolUpdate.Pricing }}' },
      { fieldId: 4539, fieldValue: '={{ $json.toolUpdate["Free Plan"] }}' },
      { fieldId: 4540, fieldValue: '={{ $json.toolUpdate.Status }}' },
      { fieldId: 4541, fieldValue: '={{ $json.toolUpdate["Priority Score"] }}' },
      { fieldId: 4542, fieldValue: '={{ $json.toolUpdate["First Seen"] }}' },
      { fieldId: 4543, fieldValue: '={{ $json.toolUpdate["Last Seen"] }}' },
      { fieldId: 4544, fieldValue: '={{ $json.toolUpdate["Sources Count"] }}' },
      { fieldId: 4545, fieldValue: '={{ $json.toolUpdate["Top Source URL"] }}' },
      { fieldId: 4546, fieldValue: '={{ $json.toolUpdate["Affiliate URL"] }}' },
      { fieldId: 4547, fieldValue: '={{ $json.toolUpdate["Affiliate Program URL"] }}' },
      { fieldId: 4548, fieldValue: '={{ $json.toolUpdate["Affiliate Program Name"] }}' },
      { fieldId: 4549, fieldValue: '={{ $json.toolUpdate.Commission }}' },
      { fieldId: 4550, fieldValue: '={{ $json.toolUpdate["Target URL"] }}' },
      { fieldId: 4551, fieldValue: '={{ $json.toolUpdate["Internal Landing URL"] }}' },
      { fieldId: 4552, fieldValue: '={{ $json.toolUpdate["Default Landing Type"] }}' },
      { fieldId: 4553, fieldValue: '={{ $json.toolUpdate["UTM Campaign"] }}' },
      { fieldId: 4554, fieldValue: '={{ $json.toolUpdate["Clicks 7d"] }}' },
      { fieldId: 4555, fieldValue: '={{ $json.toolUpdate["Clicks 30d"] }}' },
      { fieldId: 4556, fieldValue: '={{ $json.toolUpdate["Research Status"] }}' },
      { fieldId: 4557, fieldValue: '={{ $json.toolUpdate["Profile Completeness"] }}' },
      { fieldId: 4558, fieldValue: '={{ $json.toolUpdate["Queue Ready"] }}' },
      { fieldId: 4559, fieldValue: '={{ $json.toolUpdate["Pricing Source URL"] }}' },
      { fieldId: 4560, fieldValue: '={{ $json.toolUpdate["Features Source URL"] }}' },
      { fieldId: 4561, fieldValue: '={{ $json.toolUpdate["Research Sources"] }}' },
      { fieldId: 4562, fieldValue: '={{ $json.toolUpdate["Last Enriched At"] }}' },
      { fieldId: 4563, fieldValue: '={{ $json.toolUpdate["Key Features"] }}' },
      { fieldId: 4564, fieldValue: '={{ $json.toolUpdate.Pros }}' },
      { fieldId: 4565, fieldValue: '={{ $json.toolUpdate.Cons }}' },
      { fieldId: 4566, fieldValue: '={{ $json.toolUpdate["Target Audience"] }}' },
      { fieldId: 4567, fieldValue: '={{ $json.toolUpdate.Alternatives }}' },
      { fieldId: 4568, fieldValue: '={{ $json.toolUpdate.Rating }}' },
      { fieldId: 4569, fieldValue: '={{ $json.toolUpdate.Notes }}' },
    ], [480, 192]),
    baserowUpdateNode('Mark Candidate Promoted', '={{ $node["Config"].json.toolCandidatesTableId }}', '={{ $json.candidatePromotion.rowId }}', [
      { fieldId: 4527, fieldValue: '={{ $json.candidatePromotion.status }}' },
      { fieldId: 4529, fieldValue: '={{ $json.candidatePromotion.toolMasterLink }}' },
    ], [480, 320]),
  ];

  const edges = [
    ['Schedule', 'Config'],
    ['Config', 'Get Eligible Candidates'],
    ['Get Eligible Candidates', 'Get Tools Master'],
    ['Get Tools Master', 'Build Master Rows'],
    ['Build Master Rows', 'Split Tools Create'],
    ['Build Master Rows', 'Split Tools Update'],
    ['Build Master Rows', 'Split Promoted Candidates'],
    ['Split Tools Create', 'Create Tool Master'],
    ['Split Tools Update', 'Update Tool Master'],
    ['Split Promoted Candidates', 'Mark Candidate Promoted'],
  ];

  return workflow('🧰 Tool Master Builder v2', nodes, edges);
}

function createToolsMasterEnrichmentWorkflow() {
  const nodes = [
    scheduleNode('Schedule', '0 45 */4 * * *', [-960, 192]),
    setNode('Config', [
      { name: 'toolsMasterTableId', value: '479', type: 'string' },
      { name: 'maxItems', value: 15, type: 'number' },
      { name: 'requestTimeout', value: 25000, type: 'number' },
    ], [-720, 192]),
    baserowGetNode('Get Tools Master', '={{ $node["Config"].json.toolsMasterTableId }}', [-480, 192]),
    codeNode('Prepare Enrichment Queue', enrichmentPrepareCode, [-240, 192]),
    httpGetTextNode('Fetch Homepage', '={{ $json.websiteUrl }}', [0, 192], '={{ $("Config").first().json.requestTimeout }}'),
    codeNode('Discover Pages', discoverPagesCode, [240, 192]),
    httpGetTextNode('Fetch Pricing Page', '={{ $json.pricingUrl }}', [480, 64], '={{ $("Config").first().json.requestTimeout }}'),
    httpGetTextNode('Fetch Features Page', '={{ $json.featuresUrl }}', [480, 192], '={{ $("Config").first().json.requestTimeout }}'),
    httpGetTextNode('Fetch Affiliate Page', '={{ $json.affiliateProgramUrl }}', [480, 320], '={{ $("Config").first().json.requestTimeout }}'),
    codeNode('Build Research Request', buildResearchRequestCode, [720, 192]),
    httpJsonNode('Generate Research Profile', 'https://router.huggingface.co/v1/chat/completions', '={{ $json.request }}', [960, 192], '={{ $("Config").first().json.requestTimeout * 4 }}'),
    codeNode('Parse Research Profile', parseResearchProfileCode, [1200, 192]),
    baserowUpdateNode('Update Tools Master', '={{ $node["Config"].json.toolsMasterTableId }}', '={{ $json.rowId }}', [
      { fieldId: 4537, fieldValue: '={{ $json.shortDescription }}' },
      { fieldId: 4538, fieldValue: '={{ $json.pricing }}' },
      { fieldId: 4539, fieldValue: '={{ $json.freePlan }}' },
      { fieldId: 4540, fieldValue: '={{ $json.status }}' },
      { fieldId: 4546, fieldValue: '={{ $json.affiliateUrl }}' },
      { fieldId: 4547, fieldValue: '={{ $json.affiliateProgramUrl }}' },
      { fieldId: 4548, fieldValue: '={{ $json.affiliateProgramName }}' },
      { fieldId: 4549, fieldValue: '={{ $json.commission }}' },
      { fieldId: 4556, fieldValue: '={{ $json.researchStatus }}' },
      { fieldId: 4557, fieldValue: '={{ $json.profileCompleteness }}' },
      { fieldId: 4558, fieldValue: '={{ $json.queueReady }}' },
      { fieldId: 4559, fieldValue: '={{ $json.pricingSourceUrl }}' },
      { fieldId: 4560, fieldValue: '={{ $json.featuresSourceUrl }}' },
      { fieldId: 4561, fieldValue: '={{ $json.researchSources }}' },
      { fieldId: 4562, fieldValue: '={{ $json.lastEnrichedAt }}' },
      { fieldId: 4563, fieldValue: '={{ $json.keyFeatures }}' },
      { fieldId: 4564, fieldValue: '={{ $json.pros }}' },
      { fieldId: 4565, fieldValue: '={{ $json.cons }}' },
      { fieldId: 4566, fieldValue: '={{ $json.targetAudience }}' },
      { fieldId: 4567, fieldValue: '={{ $json.alternatives }}' },
      { fieldId: 4568, fieldValue: '={{ $json.rating }}' },
      { fieldId: 4569, fieldValue: '={{ $json.notesJson }}' },
    ], [1440, 192]),
  ];

  const edges = [
    ['Schedule', 'Config'],
    ['Config', 'Get Tools Master'],
    ['Get Tools Master', 'Prepare Enrichment Queue'],
    ['Prepare Enrichment Queue', 'Fetch Homepage'],
    ['Fetch Homepage', 'Discover Pages'],
    ['Discover Pages', 'Fetch Pricing Page'],
    ['Discover Pages', 'Fetch Features Page'],
    ['Discover Pages', 'Fetch Affiliate Page'],
    ['Fetch Affiliate Page', 'Build Research Request'],
    ['Build Research Request', 'Generate Research Profile'],
    ['Generate Research Profile', 'Parse Research Profile'],
    ['Parse Research Profile', 'Update Tools Master'],
  ];

  return workflow('🔎 Tools Master Enrichment v1', nodes, edges);
}

function createToolsQueueSyncWorkflow() {
  const nodes = [
    scheduleNode('Schedule', '0 20 * * * *', [-960, 192]),
    setNode('Config', [
      { name: 'toolsMasterTableId', value: '479', type: 'string' },
      { name: 'toolsTableId', value: '480', type: 'string' },
      { name: 'keywordsTableId', value: '180', type: 'string' },
      { name: 'minPriorityScore', value: 35, type: 'number' },
      { name: 'maxToolsInQueue', value: 50, type: 'number' },
    ], [-720, 192]),
    baserowGetNode('Get Existing Tools', '={{ $node["Config"].json.toolsTableId }}', [-480, 64]),
    baserowGetNode('Get Existing Keywords', '={{ $node["Config"].json.keywordsTableId }}', [-480, 192]),
    baserowGetNode('Get Tools Master', '={{ $node["Config"].json.toolsMasterTableId }}', [-480, 320]),
    codeNode('Build Queue Rows', buildQueueRowsCode, [-240, 192]),
    splitOutNode('Split Tool Creates', 'tools_create', 'tool', [0, 64]),
    splitOutNode('Split Tool Updates', 'tools_update', 'toolUpdate', [0, 192]),
    splitOutNode('Split Obsolete Tools', 'obsolete_tools', 'obsoleteTool', [0, 320]),
    splitOutNode('Split Keyword Creates', 'keywords_create', 'keyword', [0, 448]),
    baserowCreateNode('Create Tools Row', '={{ $node["Config"].json.toolsTableId }}', [
      { fieldId: 4570, fieldValue: '={{ $json.tool["id 2"] }}' },
      { fieldId: 4571, fieldValue: '={{ $json.tool.Name }}' },
      { fieldId: 4572, fieldValue: '={{ $json.tool.Category }}' },
      { fieldId: 4573, fieldValue: '={{ $json.tool.Website }}' },
      { fieldId: 4574, fieldValue: '={{ $json.tool["Affiliate Link"] }}' },
      { fieldId: 4575, fieldValue: '={{ $json.tool.Commission }}' },
      { fieldId: 4576, fieldValue: '={{ $json.tool.Price }}' },
      { fieldId: 4577, fieldValue: '={{ $json.tool["Key Features"] }}' },
      { fieldId: 4578, fieldValue: '={{ $json.tool.Pros }}' },
      { fieldId: 4579, fieldValue: '={{ $json.tool.Cons }}' },
      { fieldId: 4580, fieldValue: '={{ $json.tool.Rating }}' },
      { fieldId: 4581, fieldValue: '={{ $json.tool.Status }}' },
      { fieldId: 4582, fieldValue: '={{ $json.tool["Target Audience"] }}' },
      { fieldId: 4583, fieldValue: '={{ $json.tool.Alternatives }}' },
      { fieldId: 4584, fieldValue: '={{ $json.tool["Video Duration"] }}' },
      { fieldId: 4585, fieldValue: '={{ $json.tool["Published Date"] }}' },
    ], [240, 64]),
    baserowUpdateNode('Update Tools Row', '={{ $node["Config"].json.toolsTableId }}', '={{ $json.toolUpdate.rowId }}', [
      { fieldId: 4570, fieldValue: '={{ $json.toolUpdate["id 2"] }}' },
      { fieldId: 4571, fieldValue: '={{ $json.toolUpdate.Name }}' },
      { fieldId: 4572, fieldValue: '={{ $json.toolUpdate.Category }}' },
      { fieldId: 4573, fieldValue: '={{ $json.toolUpdate.Website }}' },
      { fieldId: 4574, fieldValue: '={{ $json.toolUpdate["Affiliate Link"] }}' },
      { fieldId: 4575, fieldValue: '={{ $json.toolUpdate.Commission }}' },
      { fieldId: 4576, fieldValue: '={{ $json.toolUpdate.Price }}' },
      { fieldId: 4577, fieldValue: '={{ $json.toolUpdate["Key Features"] }}' },
      { fieldId: 4578, fieldValue: '={{ $json.toolUpdate.Pros }}' },
      { fieldId: 4579, fieldValue: '={{ $json.toolUpdate.Cons }}' },
      { fieldId: 4580, fieldValue: '={{ $json.toolUpdate.Rating }}' },
      { fieldId: 4581, fieldValue: '={{ $json.toolUpdate.Status }}' },
      { fieldId: 4582, fieldValue: '={{ $json.toolUpdate["Target Audience"] }}' },
      { fieldId: 4583, fieldValue: '={{ $json.toolUpdate.Alternatives }}' },
      { fieldId: 4584, fieldValue: '={{ $json.toolUpdate["Video Duration"] }}' },
      { fieldId: 4585, fieldValue: '={{ $json.toolUpdate["Published Date"] }}' },
    ], [240, 192]),
    baserowDeleteNode('Delete Obsolete Tool', '={{ $node["Config"].json.toolsTableId }}', '={{ $json.obsoleteTool.rowId }}', [240, 320]),
    baserowCreateNode('Create Keyword', '={{ $node["Config"].json.keywordsTableId }}', [
      { fieldId: 1631, fieldValue: '={{ $json.keyword.Keyword }}' },
      { fieldId: 1632, fieldValue: '={{ $json.keyword["Tool Name"] }}' },
      { fieldId: 1633, fieldValue: '={{ $json.keyword["Article Type"] }}' },
      { fieldId: 1634, fieldValue: '={{ $json.keyword.Volume }}' },
      { fieldId: 1635, fieldValue: '={{ $json.keyword.Difficulty }}' },
      { fieldId: 1636, fieldValue: '={{ $json.keyword.Priority }}' },
      { fieldId: 1637, fieldValue: '={{ $json.keyword.Status }}' },
      { fieldId: 1638, fieldValue: '={{ $json.keyword["Published URL"] }}' },
      { fieldId: 1639, fieldValue: '={{ $json.keyword["Published Date"] }}' },
    ], [240, 448]),
  ];

  const edges = [
    ['Schedule', 'Config'],
    ['Config', 'Get Existing Tools'],
    ['Get Existing Tools', 'Get Existing Keywords'],
    ['Get Existing Keywords', 'Get Tools Master'],
    ['Get Tools Master', 'Build Queue Rows'],
    ['Build Queue Rows', 'Split Tool Creates'],
    ['Build Queue Rows', 'Split Tool Updates'],
    ['Build Queue Rows', 'Split Obsolete Tools'],
    ['Build Queue Rows', 'Split Keyword Creates'],
    ['Split Tool Creates', 'Create Tools Row'],
    ['Split Tool Updates', 'Update Tools Row'],
    ['Split Obsolete Tools', 'Delete Obsolete Tool'],
    ['Split Keyword Creates', 'Create Keyword'],
  ];

  return workflow('📥 Tools Queue Sync v2 (Research-gated)', nodes, edges);
}

const workflows = [
  ['tool_candidates_ingest_hn_v2.n8n.json', createCandidateIngestWorkflow()],
  ['tool_candidates_screening_v1.n8n.json', createCandidateScreeningWorkflow()],
  ['tool_master_builder_v2.n8n.json', createToolMasterBuilderWorkflow()],
  ['tools_master_enrichment_v1.n8n.json', createToolsMasterEnrichmentWorkflow()],
  ['tools_queue_sync_v2.n8n.json', createToolsQueueSyncWorkflow()],
];

for (const [fileName, wf] of workflows) {
  const filePath = writeWorkflow(fileName, wf);
  console.log('generated', path.relative(process.cwd(), filePath));
}
