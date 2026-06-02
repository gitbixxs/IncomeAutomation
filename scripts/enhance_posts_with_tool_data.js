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
    const bodyStr = body ? JSON.stringify(body) : null;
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
            try {
              resolve(JSON.parse(text));
            } catch (e) {
              reject(new Error(`Parse error (${res.statusCode}): ${text.slice(0, 200)}`));
            }
            return;
          }
          reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 400)}`));
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout')));
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeName(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, '');
}

function splitList(s) {
  if (!s) return [];
  return String(s)
    .split(/,|;|\n/g)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 6);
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

function ratingBoxHtml(tool, postLink) {
  const toolName = tool['Name'];
  const score = Number(tool['Rating']);
  const price = tool['Price'];
  const pros = splitList(tool['Pros']);
  const cons = splitList(tool['Cons']);
  const toolSlug = toSlug(toolName);
  const url = `/go/${toolSlug}`;
  const commission = tool['Commission'];
  const cookie = tool['Cookie Duration'];

  const prosHtml = pros.map((p) => `<li>${escapeHtml(p)}</li>`).join('');
  const consHtml = cons.map((c) => `<li>${escapeHtml(c)}</li>`).join('');

  const css =
    '<style>' +
    '.kitc-rating-box{background:#fff;border:1px solid #e2e8f0;border-radius:0;padding:28px;box-shadow:0 10px 30px rgba(0,0,0,.05);margin:28px 0 36px;font-family:Inter,system-ui,sans-serif}' +
    '.kitc-rating-header{display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:2px solid #f1f5f9;padding-bottom:18px;margin-bottom:18px}' +
    '.kitc-rating-title{margin:0;font-size:1.25rem;font-weight:800;line-height:1.25}' +
    '.kitc-badge{display:inline-flex;align-items:center;gap:8px;background:linear-gradient(135deg,#0575E6 0%,#00F260 100%);color:#fff;padding:6px 12px;border-radius:0;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}' +
    '.kitc-score{background:rgba(5,117,230,.08);color:#0f172a;border:1px solid rgba(5,117,230,.18);border-radius:0;padding:10px 14px;font-weight:900;display:inline-flex;align-items:baseline;gap:6px;white-space:nowrap}' +
    '.kitc-score strong{font-size:1.3rem;line-height:1}.kitc-score span{font-size:.85rem;opacity:.7}' +
    '.kitc-rating-meta{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;color:#475569;font-size:.95rem}' +
    '.kitc-chip{display:inline-flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;padding:8px 10px;border-radius:0}' +
    '.kitc-rating-grid{display:grid;grid-template-columns:1fr 1fr;gap:22px}' +
    '.kitc-rating-col h4{margin:0 0 10px;font-size:1.05rem;font-weight:800}.kitc-rating-col ul{list-style:none;padding:0;margin:0;display:grid;gap:8px}' +
    '.kitc-rating-col li{display:flex;gap:10px;align-items:flex-start;color:#0f172a}' +
    '.kitc-pro li::before{content:\"✓\";color:#16a34a;font-weight:900}.kitc-con li::before{content:\"×\";color:#ef4444;font-weight:900}' +
    '.kitc-rating-footer{margin-top:18px;display:flex;justify-content:flex-start;gap:12px;flex-wrap:wrap}' +
    '.kitc-cta{display:inline-flex;align-items:center;justify-content:center;padding:12px 16px;border-radius:0;text-decoration:none;font-weight:800;background:#0f172a;color:#fff!important}' +
    '.kitc-secondary{display:inline-flex;align-items:center;justify-content:center;padding:12px 16px;border-radius:0;text-decoration:none;font-weight:800;background:#f8fafc;border:1px solid #e2e8f0;color:#0f172a!important}' +
    '@media(max-width:700px){.kitc-rating-grid{grid-template-columns:1fr}}' +
    '</style>\n';

  return (
    `<!-- wp:html -->\n${css}<!-- /wp:html -->\n` +
    `<!-- wp:group -->\n` +
    `<div class="wp-block-group" data-kitc="rating-box">` +
    `<div class="kitc-rating-box">` +
    `<div class="kitc-rating-header">` +
    `<div>` +
    `<div class="kitc-badge">Top Empfehlung</div>` +
    `<h3 class="kitc-rating-title">${escapeHtml(toolName)} im Test</h3>` +
    `<div class="kitc-rating-meta">` +
    (price ? `<span class="kitc-chip">Preis: ${escapeHtml(price)}</span>` : ``) +
    (commission ? `<span class="kitc-chip">Affiliate: ${escapeHtml(commission)}</span>` : ``) +
    (cookie ? `<span class="kitc-chip">Cookie: ${escapeHtml(cookie)}</span>` : ``) +
    `</div>` +
    `</div>` +
    `<div class="kitc-score"><strong>${score.toFixed(1)}</strong><span>/10</span></div>` +
    `</div>` +
    `<div class="kitc-rating-grid">` +
    `<div class="kitc-rating-col kitc-pro"><h4>Vorteile</h4><ul>${prosHtml}</ul></div>` +
    `<div class="kitc-rating-col kitc-con"><h4>Nachteile</h4><ul>${consHtml}</ul></div>` +
    `</div>` +
    `<div class="kitc-rating-footer">` +
    `<a class="kitc-cta" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">👉 ${escapeHtml(toolName)} testen</a>` +
    `<a class="kitc-secondary" href="/">Alle Reviews</a>` +
    `</div>` +
    `</div>` +
    `</div>\n` +
    `<!-- /wp:group -->\n`
  );
}

function schemaJsonLd(tool, post) {
  const toolName = tool['Name'];
  const toolUrl = tool['Website'] || post.link;
  const postUrl = post.link;
  const price = tool['Price'] ? String(tool['Price']).replace(/[^0-9.,]/g, '') : '';
  const ratingValue = Number(tool['Rating']);
  const excerpt = stripHtml(post.excerpt && post.excerpt.rendered ? post.excerpt.rendered : '');

  const payload = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': postUrl,
        url: postUrl,
        name: stripHtml(post.title && post.title.rendered),
        description: excerpt,
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${postUrl}#software`,
        name: toolName,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: toolUrl,
        offers: price
          ? {
              '@type': 'Offer',
              priceCurrency: 'EUR',
              price,
              url: toolUrl,
            }
          : undefined,
      },
      {
        '@type': 'Review',
        '@id': `${postUrl}#review`,
        itemReviewed: { '@id': `${postUrl}#software` },
        reviewRating: { '@type': 'Rating', ratingValue, bestRating: 10, worstRating: 0 },
        author: { '@type': 'Organization', name: 'KI-ToolCheck', url: 'https://ki-toolcheck.de/' },
        name: stripHtml(post.title && post.title.rendered),
        url: postUrl,
        reviewBody: excerpt,
      },
    ].filter(Boolean),
  };

  return `<script type="application/ld+json">${JSON.stringify(payload)}</script>\n`;
}

function extractFaqPairsFromHtml(html) {
  const s = String(html || '');
  if (!/Häufig\s+gestellte\s+Fragen/i.test(s)) return [];
  const idx = s.search(/Häufig\s+gestellte\s+Fragen/i);
  if (idx < 0) return [];
  const tail = s.slice(idx);

  const pairs = [];
  const h3Re = /<h3\b[^>]*>([\s\S]*?)<\/h3>/gi;
  let m;
  while ((m = h3Re.exec(tail))) {
    const q = stripHtml(m[1]);
    if (!q) continue;
    const after = tail.slice(h3Re.lastIndex);
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/i;
    const pm = pRe.exec(after);
    const a = pm ? stripHtml(pm[1]) : '';
    if (!a) continue;
    pairs.push({ q, a });
    if (pairs.length >= 6) break;
  }
  return pairs;
}

function faqJsonLdFromPost(post) {
  const raw = post && post.content && typeof post.content.raw === 'string' ? post.content.raw : '';
  if (!raw) return '';
  if (raw.includes('"@type":"FAQPage"') || raw.includes('"@type": "FAQPage"')) return '';
  const pairs = extractFaqPairsFromHtml(raw);
  if (!pairs.length) return '';

  const payload = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: pairs.map((x) => ({
      '@type': 'Question',
      name: x.q,
      acceptedAnswer: { '@type': 'Answer', text: x.a },
    })),
  };

  return `<script type="application/ld+json">${JSON.stringify(payload)}</script>\n`;
}

function endCtaHtml(tool) {
  const toolName = tool['Name'];
  const toolSlug = toSlug(toolName);
  const href = `/go/${toolSlug}`;

  const css =
    '<style>' +
    '.kitc-end-cta{border:1px solid #e2e8f0;background:#fff;padding:18px;margin:28px 0 10px;font-family:Inter,system-ui,sans-serif}' +
    '.kitc-end-cta h3{margin:0 0 10px;font-size:1.15rem;font-weight:900}' +
    '.kitc-end-cta p{margin:0 0 12px;color:#334155}' +
    '.kitc-end-cta .kitc-actions{display:flex;flex-wrap:wrap;gap:10px}' +
    '.kitc-end-cta a{display:inline-flex;align-items:center;justify-content:center;padding:10px 12px;border-radius:0;text-decoration:none;font-weight:900}' +
    '.kitc-end-cta .kitc-primary{background:#0f172a;color:#fff!important}' +
    '.kitc-end-cta .kitc-secondary{background:#f8fafc;border:1px solid #e2e8f0;color:#0f172a!important}' +
    '</style>\n';

  return (
    `<!-- wp:html -->\n${css}<!-- /wp:html -->\n` +
    `<!-- wp:group -->\n` +
    `<div class="wp-block-group" data-kitc="cta-end">` +
    `<div class="kitc-end-cta">` +
    `<h3>Nächster Schritt</h3>` +
    `<p>Wenn du ${escapeHtml(toolName)} testen willst, nutze den Link. Das unterstützt KI-ToolCheck (Affiliate) – ohne Mehrkosten.</p>` +
    `<div class="kitc-actions">` +
    `<a class="kitc-primary" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(toolName)} testen</a>` +
    `<a class="kitc-secondary" href="/ki-toolfinder/">Zum KI-Tools Finder</a>` +
    `</div>` +
    `</div>` +
    `</div>\n` +
    `<!-- /wp:group -->\n`
  );
}

function normalizeHeadingsForSeo(raw) {
  if (!raw) return raw;
  let out = String(raw);
  out = out.replace(/<!--\s*wp:heading\s*\{\s*\"level\"\s*:\s*1\s*/g, '<!-- wp:heading {"level":2');
  out = out.replace(/<h1\b/gi, '<h2');
  out = out.replace(/<\/h1>/gi, '</h2>');
  return out;
}

function cleanupAiArtifacts(raw) {
  if (!raw) return raw;
  let out = String(raw);
  out = out.replace(/Nat(?:ü|&uuml;|&#252;)rlich![\s\S]{0,2500}?Block-HTML-Format:[\s\S]{0,2500}?(?=(?:<h2|<h3|<h4|<!--\s*wp:heading)|$)/gi, '');
  out = out.replace(/„`html\s*/g, '');
  out = out.replace(/```html\s*/gi, '');
  out = out.replace(/```\s*/g, '');
  out = out.replace(/(?:„|&#8222;|&bdquo;)`[\s\S]*?SEO-optimiert[\s\S]*?(?=<h|<div|<!--|$)/gi, '');
  out = out.replace(/&#8222;`html/gi, '');
  out = out.replace(/„`/g, '');
  out = out.replace(/href=\"\/tools(\/?)\"/gi, 'href="/ki-toolfinder/$1"');
  out = out.replace(/href=\"https:\/\/ki-toolcheck\.de\/tools(\/?)\"/gi, 'href="https://ki-toolcheck.de/ki-toolfinder/$1"');
  out = out.replace(/href=\"\/tools\?[^\\\"]*\"/gi, 'href="/ki-toolfinder/"');
  out = out.replace(/href=\"https:\/\/ki-toolcheck\.de\/tools\?[^\\\"]*\"/gi, 'href="https://ki-toolcheck.de/ki-toolfinder/"');
  return out;
}

function updateExistingRatingBoxLinks(raw, toolName) {
  if (!raw) return raw;
  const toolSlug = toSlug(toolName);
  const goHref = `/go/${toolSlug}`;
  let out = String(raw);
  const idx = out.indexOf('data-kitc="rating-box"');
  if (idx === -1) return out;
  const windowEnd = Math.min(out.length, idx + 12000);
  const head = out.slice(0, idx);
  const mid = out.slice(idx, windowEnd);
  const tail = out.slice(windowEnd);

  const mid2 = mid
    .replace(/(class=\"kitc-cta\"[^>]*href=\")[^\"]*(\")/i, `$1${goHref}$2`)
    .replace(/<a class=\"kitc-secondary\" href=\"\/tools\"/i, `<a class="kitc-secondary" href="/ki-toolfinder/"`);

  return head + mid2 + tail;
}

function findBestExcerptFromHtml(raw) {
  const html = String(raw || '');
  if (!html) return '';

  const banned = /(affiliate|mehrkosten|top empfehlung|inhaltsverzeichnis|alle reviews)/i;
  const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = pRe.exec(html))) {
    const t = stripHtml(m[1]);
    if (!t) continue;
    if (t.length < 80) continue;
    if (banned.test(t)) continue;
    return t;
  }

  const fallback = stripHtml(html);
  return fallback.length > 60 ? fallback : '';
}

function toExcerpt(s, maxLen) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const lim = maxLen || 155;
  if (t.length <= lim) return t;
  const cut = t.slice(0, lim + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 90 ? cut.slice(0, lastSpace) : cut.slice(0, lim)).trim();
}

function isBadExcerpt(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  if (t.length < 60) return true;
  if (/Block-HTML-Format|`html|```|Nat(?:ü|&uuml;|&#252;)rlich/i.test(t)) return true;
  if (/Top Empfehlung|Alle Reviews|Inhaltsverzeichnis|Mehr Tools|Zum KI-Tools Finder/i.test(t)) return true;
  if (/(Preis:\s*|Affiliate:\s*|Cookie:\s*)/i.test(t)) return true;
  return false;
}

function isAllLowercaseTitle(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  const letters = t.replace(/[^\p{L}]/gu, '');
  if (!letters) return false;
  return letters === letters.toLowerCase();
}

function isWeakTitle(currentTitle, toolName) {
  const t = String(currentTitle || '').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  if (isAllLowercaseTitle(t)) return true;
  const normT = normalizeName(t);
  const normTool = normalizeName(toolName);
  if (normTool && (normT === normTool || normT === `${normTool} erfahrungen`)) return true;
  if (!/erfahrungen|test|bewertung/i.test(t) && normTool && normT.includes(normTool)) return true;
  return false;
}

function buildSeoTitle(toolName, year) {
  const y = year || new Date().getFullYear();
  return `${toolName} Erfahrungen (${y}) – Test & Bewertung`;
}

function patchSchemaLdDescription(raw, excerpt) {
  const ex = escapeHtml(excerpt);
  if (!ex) return raw;
  let out = String(raw || '');
  if (!out.includes('application/ld+json')) return out;
  out = out.replace(/(\"description\"\s*:\s*\")([^\"]*)(\")/g, (m, p1, v, p3) => {
    return isBadExcerpt(v) ? `${p1}${ex}${p3}` : m;
  });
  out = out.replace(/(\"reviewBody\"\s*:\s*\")([^\"]*)(\")/g, (m, p1, v, p3) => {
    return isBadExcerpt(v) ? `${p1}${ex}${p3}` : m;
  });
  return out;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, '&quot;');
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

async function updatePost(postId, patch) {
  const wpAuth = process.env.WP_AUTH;
  const url = `https://ki-toolcheck.de/wp-json/wp/v2/posts/${postId}`;
  return requestJson('POST', url, { Authorization: wpAuth }, patch);
}

function findToolForPost(tools, post) {
  const title = stripHtml(post.title && post.title.rendered).toLowerCase();
  const slug = String(post.slug || '').toLowerCase();
  for (const t of tools) {
    const name = String(t['Name'] || '').toLowerCase();
    if (!name) continue;
    if (title.includes(name) || slug.includes(name.replace(/\s+/g, '-'))) return t;
  }
  return null;
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));

  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');

  const toolsData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'tools_snapshot.json'), 'utf8'));
  const tools = Array.isArray(toolsData.tools) ? toolsData.tools : [];
  const affiliateCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));
  const affiliateTools = Array.isArray(affiliateCfg.tools) ? affiliateCfg.tools : [];
  const affiliateByName = new Map(affiliateTools.map((t) => [normalizeName(t.name), t]));
  const mergedTools = tools.map((t) => {
    const extra = affiliateByName.get(normalizeName(t['Name'])) || null;
    if (!extra) return t;
    return {
      ...t,
      Commission: extra.commission || '',
      'Cookie Duration': extra.cookieDuration || '',
      'Target Audience': extra.targetAudience || '',
      Alternatives: Array.isArray(extra.alternatives) ? extra.alternatives : [],
    };
  });

  const posts = await listAllPosts();
  let updated = 0;
  for (const p of posts) {
    const raw = p.content && typeof p.content.raw === 'string' ? p.content.raw : '';
    if (!raw) continue;
    const tool = findToolForPost(mergedTools, p);
    if (!tool) continue;

    const hasRatingBox = raw.includes('data-kitc="rating-box"');
    const hasEndCta = raw.includes('data-kitc="cta-end"');
    const hasReviewLd = raw.includes('"@type":"Review"') || raw.includes('"@type": "Review"');

    const midParts = [];
    if (!hasRatingBox) midParts.push(ratingBoxHtml(tool, p.link));

    const suffixParts = [];
    if (!hasEndCta) suffixParts.push(endCtaHtml(tool));

    let normalizedRaw = normalizeHeadingsForSeo(raw);
    normalizedRaw = cleanupAiArtifacts(normalizedRaw);
    normalizedRaw = updateExistingRatingBoxLinks(normalizedRaw, tool['Name']);
    const excerptCandidate = toExcerpt(findBestExcerptFromHtml(normalizedRaw), 155);
    const existingExcerpt = stripHtml(p.excerpt && p.excerpt.rendered ? p.excerpt.rendered : '');
    const excerptChanged =
      !!excerptCandidate &&
      existingExcerpt !== excerptCandidate &&
      (isBadExcerpt(existingExcerpt) ||
        existingExcerpt.length < 80 ||
        existingExcerpt.length + 20 < excerptCandidate.length);

    const currentTitle = stripHtml(p.title && p.title.rendered);
    const titleChanged = isWeakTitle(currentTitle, tool['Name']);
    const newTitle = titleChanged ? buildSeoTitle(tool['Name'], 2026) : currentTitle;

    normalizedRaw = patchSchemaLdDescription(normalizedRaw, excerptCandidate);
    const contentChanged = normalizedRaw !== raw;

    const prefixParts = [];
    if (!hasReviewLd) prefixParts.push(schemaJsonLd(tool, { ...p, excerpt: { rendered: excerptCandidate } }));
    const faqLd = faqJsonLdFromPost(p);
    if (faqLd) prefixParts.push(faqLd);

    if (!prefixParts.length && !midParts.length && !suffixParts.length && !contentChanged && !excerptChanged && !titleChanged)
      continue;

    const newContent = prefixParts.join('') + midParts.join('') + normalizedRaw + suffixParts.join('');
    const patch = { content: newContent };
    if (excerptChanged) patch.excerpt = excerptCandidate;
    if (titleChanged) patch.title = newTitle;
    await updatePost(p.id, patch);
    updated++;
    process.stdout.write(`Enhanced post ${p.id}: ${stripHtml(p.title && p.title.rendered)}\n`);
  }

  process.stdout.write(`Done. Updated posts: ${updated}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
