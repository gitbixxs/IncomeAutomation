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

function wpAuth() {
  const v = process.env.WP_AUTH;
  if (!v) throw new Error('WP_AUTH missing in .env');
  return v;
}

function toSlug(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function getCategoryIdByName(name) {
  const url = `https://ki-toolcheck.de/wp-json/wp/v2/categories?search=${encodeURIComponent(name)}&per_page=100&context=edit`;
  const res = await requestJson('GET', url, { Authorization: wpAuth() });
  const found = Array.isArray(res) ? res.find((c) => String(c.name || '').toLowerCase() === String(name).toLowerCase()) : null;
  return found && found.id ? found.id : null;
}

async function upsertPostBySlug(slug, payload) {
  const base = 'https://ki-toolcheck.de/wp-json/wp/v2';
  const existing = await requestJson('GET', `${base}/posts?slug=${encodeURIComponent(slug)}&context=edit`, {
    Authorization: wpAuth(),
  });

  if (Array.isArray(existing) && existing.length) {
    const postId = existing[0].id;
    const updated = await requestJson('POST', `${base}/posts/${postId}`, { Authorization: wpAuth() }, payload);
    return { action: 'updated', id: postId, link: updated && updated.link ? updated.link : '' };
  }

  const created = await requestJson('POST', `${base}/posts`, { Authorization: wpAuth() }, payload);
  return { action: 'created', id: created && created.id, link: created && created.link ? created.link : '' };
}

function comparisonHtml(a, b) {
  const aSlug = toSlug(a.name);
  const bSlug = toSlug(b.name);

  const css =
    '<style>' +
    '.kitc-compare{border:1px solid #e2e8f0;background:#fff;padding:18px;margin:18px 0;font-family:Inter,system-ui,sans-serif}' +
    '.kitc-compare h2,.kitc-compare h3{margin:0 0 12px;font-weight:900}' +
    '.kitc-compare p{margin:0 0 10px;color:#334155}' +
    '.kitc-compare table{width:100%;border-collapse:collapse;margin:10px 0 0}' +
    '.kitc-compare th,.kitc-compare td{border:1px solid #e2e8f0;padding:10px;text-align:left;vertical-align:top}' +
    '.kitc-compare th{background:#f8fafc}' +
    '.kitc-compare .actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}' +
    '.kitc-compare a{display:inline-flex;align-items:center;justify-content:center;padding:10px 12px;border-radius:0;text-decoration:none;font-weight:900}' +
    '.kitc-compare .primary{background:#0f172a;color:#fff!important}' +
    '.kitc-compare .secondary{background:#f8fafc;border:1px solid #e2e8f0;color:#0f172a!important}' +
    '</style>\n';

  const table =
    '<figure class="wp-block-table"><table><tbody>' +
    `<tr><th>Kriterium</th><th>${escapeHtml(a.name)}</th><th>${escapeHtml(b.name)}</th></tr>` +
    `<tr><td>Preis</td><td>${escapeHtml(a.price || '—')}</td><td>${escapeHtml(b.price || '—')}</td></tr>` +
    `<tr><td>Rating</td><td>${Number(a.rating || 0).toFixed(1)}/10</td><td>${Number(b.rating || 0).toFixed(1)}/10</td></tr>` +
    `<tr><td>Für wen?</td><td>${escapeHtml(a.targetAudience || '—')}</td><td>${escapeHtml(b.targetAudience || '—')}</td></tr>` +
    '</tbody></table></figure>';

  const body =
    `<!-- wp:html -->\n${css}<!-- /wp:html -->\n` +
    `<!-- wp:group -->\n` +
    `<div class="wp-block-group" data-kitc="compare">` +
    `<div class="kitc-compare">` +
    `<p><strong>Kurzfazit:</strong> Wenn du maximale Qualität willst, ist oft das höher bewertete Tool besser. Wenn Budget & Einfachheit zählen, kann das günstigere Tool reichen.</p>` +
    `${table}` +
    `<div class="actions">` +
    `<a class="primary" href="/go/${aSlug}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.name)} testen</a>` +
    `<a class="secondary" href="/go/${bSlug}" target="_blank" rel="noopener noreferrer">${escapeHtml(b.name)} testen</a>` +
    `</div>` +
    `</div>` +
    `</div>\n` +
    `<!-- /wp:group -->\n`;

  const blocks =
    `<!-- wp:heading -->\n<h2>${escapeHtml(a.name)} vs ${escapeHtml(b.name)} – Vergleich 2026</h2>\n<!-- /wp:heading -->\n` +
    `<!-- wp:paragraph -->\n<p>In diesem Vergleich siehst du die wichtigsten Unterschiede, Stärken und Schwächen – damit du schnell entscheiden kannst, welches Tool besser zu dir passt.</p>\n<!-- /wp:paragraph -->\n` +
    body +
    `<!-- wp:heading {"level":3} -->\n<h3>Alternativen & nächste Schritte</h3>\n<!-- /wp:heading -->\n` +
    `<!-- wp:paragraph -->\n<p>Sieh dir auch weitere Reviews im <a href="/tools">KI-Tools Finder</a> an.</p>\n<!-- /wp:paragraph -->\n`;

  return blocks;
}

function buildToolIndex() {
  const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'tools_snapshot.json'), 'utf8'));
  const affiliateCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));

  const snapTools = Array.isArray(snapshot.tools) ? snapshot.tools : [];
  const affTools = Array.isArray(affiliateCfg.tools) ? affiliateCfg.tools : [];

  const byName = new Map();
  for (const t of snapTools) {
    const name = t['Name'];
    if (!name) continue;
    byName.set(normalizeName(name), {
      name,
      price: t['Price'] || '',
      rating: typeof t['Rating'] === 'number' ? t['Rating'] : Number(t['Rating'] || 0),
      targetAudience: '',
      alternatives: [],
    });
  }

  for (const t of affTools) {
    const k = normalizeName(t.name);
    const existing = byName.get(k) || { name: t.name };
    byName.set(k, {
      ...existing,
      name: t.name,
      price: existing.price || t.price || '',
      rating: Number.isFinite(existing.rating) && existing.rating ? existing.rating : Number(t.rating || 0),
      targetAudience: t.targetAudience || existing.targetAudience || '',
      alternatives: Array.isArray(t.alternatives) ? t.alternatives.slice(0, 4) : [],
    });
  }

  return { tools: Array.from(byName.values()), byName };
}

function normalizeName(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, '');
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  wpAuth();

  const compareCatId = await getCategoryIdByName('Tool-Vergleiche');
  if (!compareCatId) throw new Error('WordPress Kategorie "Tool-Vergleiche" nicht gefunden');

  const { tools, byName } = buildToolIndex();

  const existingPairs = new Set();
  let createdOrUpdated = 0;

  for (const t of tools) {
    const a = t;
    const alts = Array.isArray(a.alternatives) ? a.alternatives.slice(0, 2) : [];
    if (!alts.length) continue;

    for (const altName of alts) {
      const b = byName.get(normalizeName(altName));
      if (!b || !b.name) continue;

      const aSlug = toSlug(a.name);
      const bSlug = toSlug(b.name);
      const key = [aSlug, bSlug].sort().join('|');
      if (existingPairs.has(key)) continue;
      existingPairs.add(key);

      const slug = `${aSlug}-vs-${bSlug}`;
      const title = `${a.name} vs ${b.name}: Vergleich 2026`;
      const content = comparisonHtml(a, b);

      const res = await upsertPostBySlug(slug, {
        title,
        slug,
        status: 'publish',
        categories: [compareCatId],
        content,
        excerpt: `${a.name} vs ${b.name} im Vergleich: Preise, Rating, Zielgruppe und Empfehlung.`,
      });

      createdOrUpdated++;
      process.stdout.write(`${res.action}: ${title} -> ${res.link}\n`);
    }
  }

  process.stdout.write(`Done. Vergleichsseiten erstellt/aktualisiert: ${createdOrUpdated}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
