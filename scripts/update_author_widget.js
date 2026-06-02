const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

function phpSerializeAssoc(obj) {
  const entries = Object.entries(obj);
  let out = `a:${entries.length}:{`;
  for (const [k, v] of entries) {
    const key = String(k);
    const val = String(v ?? '');
    out += `s:${Buffer.byteLength(key, 'utf8')}:\"${key}\";`;
    out += `s:${Buffer.byteLength(val, 'utf8')}:\"${val}\";`;
  }
  out += '}';
  return out;
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');

  const settings = await requestJson('GET', 'https://ki-toolcheck.de/wp-json/wp/v2/settings', { Authorization: wpAuth });
  let imageUrl = '';
  if (settings && settings.site_logo) {
    try {
      const media = await requestJson('GET', `https://ki-toolcheck.de/wp-json/wp/v2/media/${settings.site_logo}`, { Authorization: wpAuth });
      imageUrl = media && media.source_url ? media.source_url : '';
    } catch (e) {
      imageUrl = '';
    }
  }

  const widgetId = 'blogus-author-widget-1';
  const widgetUrlEdit = `https://ki-toolcheck.de/wp-json/wp/v2/widgets/${widgetId}?context=edit`;
  const widgetUrl = `https://ki-toolcheck.de/wp-json/wp/v2/widgets/${widgetId}`;

  if (process.argv.includes('--dump')) {
    const widget = await requestJson('GET', widgetUrlEdit, { Authorization: wpAuth });
    const outDir = path.join(__dirname, '..', 'backups');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, `widget-${widgetId}.json`);
    fs.writeFileSync(outPath, JSON.stringify(widget, null, 2));
    process.stdout.write(`Dumped: ${outPath}\n`);
    return;
  }

  const current = await requestJson('GET', widgetUrlEdit, { Authorization: wpAuth });
  const currentHash = current && current.instance && current.instance.hash ? String(current.instance.hash) : '';

  const rawInstance = {
    facebook: 'https://www.facebook.com/profile.php?id=61563874821494',
    open_btnone_new_window: 'on',
    image_uri: imageUrl || 'https://ki-toolcheck.de/wp-content/uploads/2026/05/ki-toolcheck-logo.png',
    title: 'Über KI-ToolCheck',
    name: 'KI-ToolCheck',
    desc: 'KI-ToolCheck testet KI-Tools im Alltag: Features, Preise, Workflows und echte Ergebnisse. Ziel ist ein klarer Überblick, damit du schneller die richtigen Tools fürs Business findest.',
    twt: 'https://x.com/bixxs',
    insta: 'https://www.instagram.com/bizpunk72/',
    youtube: 'https://www.youtube.com/@AIandTechnologyNews',
  };

  const serialized = phpSerializeAssoc(rawInstance);
  const encoded = Buffer.from(serialized, 'utf8').toString('base64');
  const hash = crypto.createHash('md5').update(serialized, 'utf8').digest('hex');
  const instance = { encoded, hash };

  if (hash === currentHash) {
    process.stdout.write(`No change needed (hash already matches).\n`);
    return;
  }

  const attempts = [
    { method: 'PUT', url: widgetUrlEdit, body: { instance } },
    { method: 'POST', url: widgetUrlEdit, body: { instance } },
    { method: 'PUT', url: widgetUrl, body: { instance } },
    { method: 'POST', url: widgetUrl, body: { instance } },
    { method: 'PUT', url: widgetUrlEdit, body: instance },
    { method: 'POST', url: widgetUrlEdit, body: instance },
    { method: 'PUT', url: widgetUrl, body: instance },
    { method: 'POST', url: widgetUrl, body: instance },
  ];

  let lastErr = null;
  for (const a of attempts) {
    try {
      await requestJson(a.method, a.url, { Authorization: wpAuth }, a.body);
      const after = await requestJson('GET', widgetUrlEdit, { Authorization: wpAuth });
      const afterHash = after && after.instance && after.instance.hash ? String(after.instance.hash) : '';
      if (afterHash === hash) {
        process.stdout.write(`Updated widget: ${widgetId}\n`);
        return;
      }
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Failed to update widget');
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
