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

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');

  const outDir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(outDir, { recursive: true });

  const dumpAll = process.argv.includes('--dump-all');
  const fixDuplicates = process.argv.includes('--fix-duplicates');
  const removeSidebarSearch = process.argv.includes('--remove-sidebar-search');

  if (dumpAll || fixDuplicates) {
    const listUrl = `https://ki-toolcheck.de/wp-json/wp/v2/sidebars?context=edit&per_page=100`;
    const sidebars = await requestJson('GET', listUrl, { Authorization: wpAuth });
    fs.writeFileSync(path.join(outDir, `sidebars.json`), JSON.stringify(sidebars, null, 2));

    const searchWidgetId = 'block-2';
    const touched = [];

    for (const sb of Array.isArray(sidebars) ? sidebars : []) {
      const id = sb && sb.id ? String(sb.id) : '';
      if (!id) continue;
      const widgets = Array.isArray(sb.widgets) ? sb.widgets.slice() : [];
      if (!widgets.includes(searchWidgetId)) continue;
      if (!fixDuplicates) continue;

      if (id === 'sidebar-1') continue;
      const next = widgets.filter((w) => w !== searchWidgetId);
      const url = `https://ki-toolcheck.de/wp-json/wp/v2/sidebars/${id}?context=edit`;
      await requestJson('PUT', url, { Authorization: wpAuth }, { widgets: next });
      touched.push({ sidebar: id, removed: searchWidgetId });
    }

    if (fixDuplicates) {
      fs.writeFileSync(path.join(outDir, `sidebars-updated.json`), JSON.stringify(touched, null, 2));
      process.stdout.write(`Updated sidebars: ${touched.length}\n`);
    } else {
      process.stdout.write(`Dumped sidebars: ${Array.isArray(sidebars) ? sidebars.length : 0}\n`);
    }
    return;
  }

  const sidebarId = 'sidebar-1';
  const url = `https://ki-toolcheck.de/wp-json/wp/v2/sidebars/${sidebarId}?context=edit`;
  const sidebar = await requestJson('GET', url, { Authorization: wpAuth });
  fs.writeFileSync(path.join(outDir, `sidebar-${sidebarId}.json`), JSON.stringify(sidebar, null, 2));

  const widgets = Array.isArray(sidebar.widgets) ? sidebar.widgets.slice() : [];

  if (removeSidebarSearch) {
    const next = widgets.filter((id) => id !== 'block-2');
    if (JSON.stringify(next) === JSON.stringify(widgets)) {
      process.stdout.write(`No sidebar changes needed: ${sidebarId}\n`);
      return;
    }
    await requestJson('PUT', url, { Authorization: wpAuth }, { widgets: next });
    process.stdout.write(`Updated sidebar: ${sidebarId}\n`);
    return;
  }

  const cleaned = widgets.filter((id) => id !== 'blogus-author-widget-1');
  const ensureSearch = 'block-2';
  const next = cleaned.includes(ensureSearch) ? cleaned : [ensureSearch, ...cleaned];

  if (JSON.stringify(next) === JSON.stringify(widgets)) {
    process.stdout.write(`No sidebar changes needed: ${sidebarId}\n`);
    return;
  }

  await requestJson('PUT', url, { Authorization: wpAuth }, { widgets: next });
  process.stdout.write(`Updated sidebar: ${sidebarId}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
