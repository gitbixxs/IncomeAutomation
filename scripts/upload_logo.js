const fs = require('fs');
const https = require('https');
const path = require('path');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';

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

function wpAuth() {
  const auth = process.env.WP_AUTH;
  if (!auth) throw new Error('WP_AUTH missing in .env');
  return auth;
}

function guessMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

async function uploadMedia(filePath) {
  return new Promise((resolve, reject) => {
    const fileData = fs.readFileSync(filePath);
    const filename = path.basename(filePath);
    const mimeType = guessMimeType(filePath);
    
    const req = https.request(`${WP_URL}/media`, {
      method: 'POST',
      headers: {
        'Authorization': wpAuth(),
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename="${filename}"`
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch(e) {
          reject(new Error('Failed to parse response: ' + data));
        }
      });
    });
    
    req.on('error', reject);
    req.write(fileData);
    req.end();
  });
}

async function updateSettings(logoId) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      site_logo: logoId,
      site_icon: logoId
    });
    
    const req = https.request(`${WP_URL}/settings`, {
      method: 'POST',
      headers: {
        'Authorization': wpAuth(),
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch(e) {
          reject(new Error('Failed to parse response: ' + data));
        }
      });
    });
    
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function run() {
  try {
    loadEnvFromFile(path.join(__dirname, '..', '.env'));

    const downloadsDir = path.join(__dirname, '..', 'downloads');
    const logoPath = path.join(downloadsDir, 'kitc-logo-3d.png');
    const heroPath = path.join(downloadsDir, 'kitc-hero-2560x900.png');
    const heroMobilePath = path.join(downloadsDir, 'kitc-hero-mobile-1080x1350.png');

    for (const p of [logoPath, heroPath, heroMobilePath]) {
      if (!fs.existsSync(p)) throw new Error(`Missing file: ${p}`);
    }

    const uploaded = {};

    const logo = await uploadMedia(logoPath);
    if (!logo.id) throw new Error('Logo upload failed: ' + JSON.stringify(logo));
    uploaded.logo = { id: logo.id, url: logo.source_url || '' };

    const hero = await uploadMedia(heroPath);
    if (!hero.id) throw new Error('Hero upload failed: ' + JSON.stringify(hero));
    uploaded.hero = { id: hero.id, url: hero.source_url || '' };

    const heroMobile = await uploadMedia(heroMobilePath);
    if (!heroMobile.id) throw new Error('Hero mobile upload failed: ' + JSON.stringify(heroMobile));
    uploaded.heroMobile = { id: heroMobile.id, url: heroMobile.source_url || '' };

    await updateSettings(logo.id);

    process.stdout.write(JSON.stringify(uploaded, null, 2) + '\n');
  } catch(e) {
    process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
    process.exit(1);
  }
}

run();
