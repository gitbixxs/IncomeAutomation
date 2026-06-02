const https = require('https');
const fs = require('fs');
const path = require('path');

function loadEnvFromFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function requestJson(method, url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const bodyStr = body === undefined ? null : JSON.stringify(body);
    const req = https.request(
      {
        method,
        hostname: u.hostname,
        path: u.pathname + u.search,
        headers: {
          ...headers,
          ...(bodyStr ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr) } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            if (!text) return resolve(null);
            try {
              resolve(JSON.parse(text));
            } catch (e) {
              reject(new Error(`Parse error (${res.statusCode}): ${text.slice(0, 400)}`));
            }
            return;
          }
          reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 800)}`));
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout')));
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function normalizeName(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, '');
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function listAllPosts() {
  const wpAuth = process.env.WP_AUTH;
  const base = 'https://ki-toolcheck.de/wp-json/wp/v2/posts';
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const url = `${base}?per_page=100&page=${page}&context=edit`;
    try {
      const batch = await requestJson('GET', url, { Authorization: wpAuth });
      if (!Array.isArray(batch) || batch.length === 0) break;
      all.push(...batch);
      if (batch.length < 100) break;
    } catch (e) {
      break;
    }
  }
  return all;
}

function findPostForTool(posts, toolName) {
  const n = normalizeName(toolName);
  const exact = posts.find((p) => normalizeName(stripHtml(p.title && p.title.rendered)) === n);
  if (exact) return exact;
  const includes = posts.find((p) => normalizeName(stripHtml(p.title && p.title.rendered)).includes(n));
  return includes || null;
}

async function listBaserowFields(baseUrl, token, tableId) {
  const url = `${baseUrl}/api/database/fields/table/${tableId}/`;
  const res = await requestJson('GET', url, { Authorization: `Token ${token}` });
  return Array.isArray(res) ? res : [];
}

async function listBaserowRows(baseUrl, token, tableId, size = 200) {
  const out = [];
  let page = 1;
  while (true) {
    const url = `${baseUrl}/api/database/rows/table/${tableId}/?user_field_names=true&page=${page}&size=${size}`;
    const res = await requestJson('GET', url, { Authorization: `Token ${token}` });
    const rows = res && Array.isArray(res.results) ? res.results : [];
    out.push(...rows);
    if (!res || !res.next || rows.length === 0) break;
    page++;
    if (page > 50) break;
  }
  return out;
}

async function updateBaserowRow(baseUrl, token, tableId, rowId, payload) {
  const url = `${baseUrl}/api/database/rows/table/${tableId}/${rowId}/?user_field_names=true`;
  return requestJson('PATCH', url, { Authorization: `Token ${token}` }, payload);
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));

  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');

  const baserowUrl = (process.env.BASEROW_URL || 'https://api.baserow.io').replace(/\/+$/, '');
  const baserowToken = process.env.BASEROW_TOKEN;
  if (!baserowToken) throw new Error('BASEROW_TOKEN missing in .env');

  const tableId = process.env.BASEROW_TOOLS_TABLE_ID ? Number(process.env.BASEROW_TOOLS_TABLE_ID) : 177;
  if (!tableId || !Number.isFinite(tableId)) throw new Error('BASEROW_TOOLS_TABLE_ID invalid');

  const fields = await listBaserowFields(baserowUrl, baserowToken, tableId);
  const fieldNames = new Set(fields.map((f) => String(f && f.name ? f.name : '')).filter(Boolean));

  const candidates = [
    { key: 'WP Post ID', build: (p) => (p && p.id ? p.id : null) },
    { key: 'WP Post Slug', build: (p) => (p && p.slug ? p.slug : '') },
    { key: 'WP Post URL', build: (p) => (p && p.link ? p.link : '') },
    { key: 'Published URL', build: (p) => (p && p.link ? p.link : '') },
    { key: 'Published Date', build: () => new Date().toISOString() },
    { key: 'Status', build: () => 'Published' },
  ];
  const writable = candidates.filter((c) => fieldNames.has(c.key));

  if (writable.length === 0) {
    process.stdout.write(
      `Keine passenden Baserow-Felder gefunden. Erwartet z.B.: ${candidates.map((c) => `"${c.key}"`).join(', ')}\n`
    );
    return;
  }

  const posts = await listAllPosts();
  const rows = await listBaserowRows(baserowUrl, baserowToken, tableId);
  let updated = 0;

  for (const row of rows) {
    const toolName = row['Name'] || row['Tool Name'] || row['toolName'] || '';
    if (!toolName) continue;
    const post = findPostForTool(posts, toolName);
    if (!post) continue;

    const patch = {};
    for (const c of writable) {
      patch[c.key] = c.build(post);
    }

    const hasAny = Object.keys(patch).some((k) => patch[k] !== null && patch[k] !== '');
    if (!hasAny) continue;

    await updateBaserowRow(baserowUrl, baserowToken, tableId, row.id, patch);
    updated++;
    process.stdout.write(`Synced "${toolName}" -> ${post.link}\n`);
  }

  process.stdout.write(`Done. Updated rows: ${updated}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
