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

function slugify(s) {
  return stripHtml(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-') || 'section';
}

function addIdsAndCollect(content) {
  const seen = new Set();
  const items = [];
  const out = content.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (m, lvl, attrs, inner) => {
    const level = Number(lvl);
    const existingIdMatch = attrs.match(/\sid\s*=\s*(['"])(.*?)\1/i);
    let id = existingIdMatch ? existingIdMatch[2] : '';
    if (!id) {
      const base = slugify(inner);
      id = base;
      let i = 2;
      while (seen.has(id)) {
        id = `${base}-${i++}`;
      }
      attrs = `${attrs} id="${id}"`;
    }
    seen.add(id);
    const label = stripHtml(inner);
    if (label) items.push({ id, label, level });
    return `<h${level}${attrs}>${inner}</h${level}>`;
  });
  return { content: out, items };
}

function buildToc(items) {
  const relevant = items.filter((x) => x.level === 2 || x.level === 3);
  if (relevant.length < 3) return '';
  const li = relevant
    .map((x) => {
      const indent = x.level === 3 ? ' style="margin-left:14px"' : '';
      return `<li${indent}><a href="#${x.id}">${escapeHtml(x.label)}</a></li>`;
    })
    .join('');
  return (
    `<!-- wp:group -->\n` +
    `<div class="wp-block-group" data-kitc="toc">` +
    `<div class="kitc-toc">` +
    `<div class="kitc-toc-title">Inhaltsverzeichnis</div>` +
    `<ol>${li}</ol>` +
    `</div>` +
    `</div>\n` +
    `<!-- /wp:group -->\n`
  );
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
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

async function updatePostContent(postId, content) {
  const wpAuth = process.env.WP_AUTH;
  const url = `https://ki-toolcheck.de/wp-json/wp/v2/posts/${postId}`;
  return requestJson('POST', url, { Authorization: wpAuth }, { content });
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');

  const posts = await listAllPosts();
  let updated = 0;
  for (const p of posts) {
    const raw = p.content && typeof p.content.raw === 'string' ? p.content.raw : '';
    if (!raw) continue;
    if (!raw.includes('data-kitc="rating-box"')) continue;
    if (raw.includes('data-kitc="toc"')) continue;

    const { content: withIds, items } = addIdsAndCollect(raw);
    const toc = buildToc(items);
    if (!toc) continue;

    const idx = withIds.indexOf('data-kitc="rating-box"');
    if (idx === -1) continue;
    const insertAt = withIds.indexOf('<!-- /wp:group -->', idx);
    if (insertAt === -1) continue;
    const after = insertAt + '<!-- /wp:group -->'.length;
    const next = withIds.slice(0, after) + '\n' + toc + withIds.slice(after);

    await updatePostContent(p.id, next);
    updated++;
    process.stdout.write(`Added TOC to post ${p.id}: ${stripHtml(p.title && p.title.rendered)}\n`);
  }
  process.stdout.write(`Done. Updated posts: ${updated}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});

