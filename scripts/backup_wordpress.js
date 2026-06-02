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

function httpJson(method, url, headers, body) {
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
              reject(new Error(`Failed to parse JSON (${res.statusCode}) from ${u.pathname}: ${text.slice(0, 200)}`));
            }
            return;
          }
          reject(new Error(`HTTP ${res.statusCode} from ${u.pathname}: ${text.slice(0, 400)}`));
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout')));
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function httpText(method, url, headers) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      { method, hostname: u.hostname, path: u.pathname + u.search, headers: { ...headers } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode || 0, text });
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout')));
    req.end();
  });
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));

  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing. Add it to .env as WP_AUTH="Basic ...."');

  const wpBase = 'https://ki-toolcheck.de/wp-json/wp/v2';
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, '..', 'backups', `wp-backup-${ts}`);
  fs.mkdirSync(backupDir, { recursive: true });

  const authHeaders = { Authorization: wpAuth };

  const outputs = [];
  const saveJson = async (name, url) => {
    const data = await httpJson('GET', url, authHeaders);
    fs.writeFileSync(path.join(backupDir, name), JSON.stringify(data, null, 2));
    outputs.push(name);
  };

  const saveText = async (name, url) => {
    const { status, text } = await httpText('GET', url, {});
    fs.writeFileSync(path.join(backupDir, name), text);
    outputs.push(`${name} (HTTP ${status})`);
  };

  await saveJson('settings.json', `${wpBase}/settings`);
  await saveJson('pages.json', `${wpBase}/pages?per_page=100&context=edit`);
  await saveJson('posts-page-1.json', `${wpBase}/posts?per_page=100&page=1&context=edit`);
  await saveJson('categories.json', `${wpBase}/categories?per_page=100&context=edit`);
  await saveJson('tags.json', `${wpBase}/tags?per_page=100&context=edit`);

  try {
    await saveJson('widgets.json', `https://ki-toolcheck.de/wp-json/wp/v2/widgets?context=edit&per_page=100`);
  } catch (e) {
    fs.writeFileSync(path.join(backupDir, 'widgets.json.error.txt'), String(e.message || e));
    outputs.push('widgets.json.error.txt');
  }

  await saveText('homepage.html', 'https://ki-toolcheck.de/');

  fs.writeFileSync(path.join(backupDir, '_manifest.json'), JSON.stringify({ createdAt: ts, files: outputs }, null, 2));

  process.stdout.write(`Backup created: ${backupDir}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});

