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

function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function removePassendDazuBlock(content) {
  let next = content;
  next = next.replace(/<!--\s*wp:paragraph\s*-->\s*<p><strong>Passend dazu:<\/strong>[\s\S]*?<\/p>\s*<!--\s*\/wp:paragraph\s*-->\s*/gi, '');
  next = next.replace(/<p><strong>Passend dazu:<\/strong>[\s\S]*?<\/p>\s*/gi, '');
  return next;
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
  let cleaned = 0;
  for (const p of posts) {
    const raw = p.content && typeof p.content.raw === 'string' ? p.content.raw : '';
    if (!raw) continue;
    if (!raw.includes('Passend dazu:')) continue;
    const next = removePassendDazuBlock(raw);
    if (next === raw) continue;
    await updatePostContent(p.id, next);
    cleaned++;
    process.stdout.write(`Cleaned post ${p.id}: ${stripHtml(p.title && p.title.rendered)}\n`);
  }
  process.stdout.write(`Done. Cleaned posts: ${cleaned}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});

