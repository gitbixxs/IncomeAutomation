const https = require('https');
const fs = require('fs');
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
  const v = process.env.WP_AUTH;
  if (!v) throw new Error('WP_AUTH missing in .env');
  return v;
}

async function api(method, endpoint, body = null) {
  return new Promise((resolve) => {
    const url = new URL(`${WP_URL}/${endpoint}`);
    const opts = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method,
      headers: {
        'Authorization': wpAuth(),
        'Content-Type': 'application/json'
      }
    };
    const req = https.request(opts, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    });
    req.on('error', (e) => resolve({ status: 500, error: e }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function normalizeUrl(u) {
  return String(u || '').trim().replace(/\/+$/, '');
}

async function ensureMenuItem(menuId, { title, url, order }) {
  const itemsRes = await api('GET', `menu-items?menus=${menuId}`);
  if (itemsRes.status !== 200) throw new Error(`Failed to list menu items: HTTP ${itemsRes.status}`);
  const items = JSON.parse(itemsRes.data);
  const target = normalizeUrl(url);

  const exists = Array.isArray(items) && items.some((it) => normalizeUrl(it && it.url) === target);
  if (exists) {
    process.stdout.write(`Menüeintrag existiert bereits: ${title} -> ${url}\n`);
    return { action: 'exists' };
  }

  const maxOrder = Array.isArray(items) ? Math.max(0, ...items.map((it) => Number(it && it.menu_order) || 0)) : 0;
  const menu_order = Number.isFinite(order) && order > 0 ? order : maxOrder + 1;
  const createRes = await api('POST', 'menu-items', { menu_order, title, url, status: 'publish', menus: menuId });
  if (createRes.status < 200 || createRes.status >= 300) throw new Error(`Failed to create menu item: HTTP ${createRes.status} ${createRes.data}`);
  process.stdout.write(`Menüeintrag hinzugefügt: ${title} -> ${url}\n`);
  return { action: 'created' };
}

async function syncSingleMenuItem(menuId, { title, targetUrl, oldUrls, order }) {
  const itemsRes = await api('GET', `menu-items?menus=${menuId}`);
  if (itemsRes.status !== 200) throw new Error(`Failed to list menu items: HTTP ${itemsRes.status}`);
  const items = JSON.parse(itemsRes.data);

  const target = normalizeUrl(targetUrl);
  const old = Array.isArray(oldUrls) ? oldUrls.map(normalizeUrl) : [];

  const matches = (it) => {
    const itUrl = normalizeUrl(it && it.url);
    const itTitle = String(it && it.title && it.title.rendered ? it.title.rendered : it && it.title ? it.title : '').trim();
    if (itTitle === title) return true;
    if (itUrl === target) return true;
    if (old.includes(itUrl)) return true;
    return false;
  };

  const candidates = Array.isArray(items) ? items.filter(matches) : [];
  const exact = candidates.find((it) => normalizeUrl(it && it.url) === target);

  let keeper = exact || candidates[0] || null;

  if (!keeper) {
    await ensureMenuItem(menuId, { title, url: targetUrl, order });
    return { action: 'created' };
  }

  const keeperUrl = normalizeUrl(keeper.url);
  const keeperTitle = String(keeper.title && keeper.title.rendered ? keeper.title.rendered : '').trim() || title;

  if (keeperUrl !== target || keeperTitle !== title || (Number(order) > 0 && Number(keeper.menu_order) !== Number(order))) {
    const updateRes = await api('POST', `menu-items/${keeper.id}`, {
      title,
      url: targetUrl,
      status: 'publish',
      menu_order: Number(order) > 0 ? Number(order) : keeper.menu_order,
      menus: menuId,
    });
    if (updateRes.status < 200 || updateRes.status >= 300) throw new Error(`Failed to update menu item: HTTP ${updateRes.status} ${updateRes.data}`);
    process.stdout.write(`Menüeintrag aktualisiert: ${title} -> ${targetUrl}\n`);
  }

  for (const it of candidates) {
    if (it.id === keeper.id) continue;
    const delRes = await api('DELETE', `menu-items/${it.id}?force=true`);
    if (delRes.status >= 200 && delRes.status < 300) {
      process.stdout.write(`Menü-Duplikat entfernt: ${it.id}\n`);
    }
  }

  return { action: 'synced' };
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  wpAuth();

  const menuId = process.env.WP_PRIMARY_MENU_ID ? Number(process.env.WP_PRIMARY_MENU_ID) : 46;
  if (!menuId || !Number.isFinite(menuId)) throw new Error('WP_PRIMARY_MENU_ID invalid');

  await syncSingleMenuItem(menuId, {
    title: 'KI-Tools Finder',
    targetUrl: 'https://ki-toolcheck.de/ki-toolfinder',
    oldUrls: ['https://ki-toolcheck.de/tools'],
    order: 2,
  });
}

run();
