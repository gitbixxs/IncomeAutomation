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

function normalizeTitle(html) {
  const text = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return text.replace(/[^a-z0-9äöüß ]/g, '').replace(/\s+/g, ' ').trim();
}

async function listAllPosts() {
  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');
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

async function updatePostStatus(postId, status) {
  const wpAuth = process.env.WP_AUTH;
  const url = `https://ki-toolcheck.de/wp-json/wp/v2/posts/${postId}`;
  return requestJson('POST', url, { Authorization: wpAuth }, { status });
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const reportDir = path.join(__dirname, '..', 'backups', `dedupe-${ts}`);
  fs.mkdirSync(reportDir, { recursive: true });

  const posts = await listAllPosts();
  const groups = new Map();

  for (const p of posts) {
    const key = normalizeTitle(p.title && p.title.rendered ? p.title.rendered : '');
    if (!key) continue;
    const arr = groups.get(key) || [];
    arr.push(p);
    groups.set(key, arr);
  }

  const duplicates = [];

  for (const [key, arr] of groups.entries()) {
    if (arr.length < 2) continue;
    const sorted = arr.slice().sort((a, b) => {
      const am = (a.modified_gmt || a.date_gmt || '').toString();
      const bm = (b.modified_gmt || b.date_gmt || '').toString();
      return bm.localeCompare(am);
    });
    const keep = sorted[0];
    const drop = sorted.slice(1);
    duplicates.push({
      key,
      keep: { id: keep.id, slug: keep.slug, status: keep.status, link: keep.link, modified_gmt: keep.modified_gmt },
      drop: drop.map((d) => ({ id: d.id, slug: d.slug, status: d.status, link: d.link, modified_gmt: d.modified_gmt })),
    });
  }

  fs.writeFileSync(path.join(reportDir, 'duplicates.json'), JSON.stringify(duplicates, null, 2));

  let changed = 0;
  for (const g of duplicates) {
    for (const d of g.drop) {
      if (d.status === 'draft') continue;
      await updatePostStatus(d.id, 'draft');
      changed++;
    }
  }

  fs.writeFileSync(path.join(reportDir, 'result.json'), JSON.stringify({ totalPosts: posts.length, duplicateGroups: duplicates.length, setToDraft: changed }, null, 2));
  process.stdout.write(`Dedup done. Drafted: ${changed}. Report: ${reportDir}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});

