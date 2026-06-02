const puppeteer = require('puppeteer');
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

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));

  const listOnly = String(process.env.LIST_PLUGINS || '').trim() === '1';
  const zipPath = process.env.PLUGIN_ZIP_PATH || path.join(__dirname, '..', 'kitc-hero-injector.zip');
  const pluginKey = process.env.PLUGIN_KEY || 'kitc-hero-injector/kitc-hero-injector.php';
  const pluginMatch = process.env.PLUGIN_MATCH || 'kitc-hero-injector';
  const expectedPluginId = process.env.EXPECTED_PLUGIN_ID || '';
  const deactivateMatch = String(process.env.DEACTIVATE_MATCH || '').trim();
  const skipUpload = String(process.env.SKIP_UPLOAD || '').trim() === '1';

  if (!listOnly && !skipUpload && !fs.existsSync(zipPath)) {
    throw new Error(`Plugin zip not found: ${zipPath}`);
  }

  let adminUser = process.env.WP_ADMIN_USER || '';
  let adminPass = process.env.WP_ADMIN_PASS || '';

  if (!adminUser || !adminPass) {
    const auth = process.env.WP_AUTH || '';
    const m = auth.match(/^\s*Basic\s+(.+)\s*$/i);
    if (m) {
      try {
        const decoded = Buffer.from(m[1], 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        if (idx > 0) {
          adminUser = decoded.slice(0, idx);
          adminPass = decoded.slice(idx + 1);
        }
      } catch (e) {}
    }
  }

  if (!adminUser || !adminPass) {
    throw new Error('Missing WP_ADMIN_USER/WP_ADMIN_PASS in .env (or could not derive credentials from WP_AUTH).');
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();

  try {
    const ensureLoggedIn = async (url) => {
      await page.goto(url, { waitUntil: 'networkidle2' });
      if (page.url().includes('wp-login.php')) {
        await page.waitForSelector('#user_login', { timeout: 15000 });
        await page.type('#user_login', adminUser);
        await page.type('#user_pass', adminPass);
        await page.click('#wp-submit');
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
        await page.goto(url, { waitUntil: 'networkidle2' });
      }
    };

    const readAdminNotice = async () => {
      try {
        return await page.evaluate(() => {
          const nodes = Array.from(document.querySelectorAll('.notice, .error, #message')).slice(0, 6);
          const text = nodes.map((n) => (n && n.textContent ? n.textContent.trim() : '')).filter(Boolean).join(' | ');
          return text || '';
        });
      } catch (e) {
        return '';
      }
    };

    await ensureLoggedIn('https://ki-toolcheck.de/wp-admin/plugins.php?plugin_status=all');

    if (listOnly) {
      const rows = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('tr[data-plugin]')).map((tr) => {
          const key = tr.getAttribute('data-plugin') || '';
          const nameEl = tr.querySelector('.plugin-title strong');
          const name = nameEl && nameEl.textContent ? nameEl.textContent.trim() : '';
          const metaEl = tr.querySelector('.plugin-version-author-uri');
          const meta = metaEl && metaEl.textContent ? metaEl.textContent.replace(/\s+/g, ' ').trim() : '';
          const active = tr.classList.contains('active');
          return { key, name, meta, active };
        });
      });
      const filtered = rows.filter((r) => /kitc/i.test(r.key) || /KI-ToolCheck/i.test(r.name));
      process.stdout.write(JSON.stringify(filtered, null, 2) + '\n');
      return;
    }

    if (deactivateMatch) {
      const toDeactivate = await page.evaluate((match, keepKey) => {
        let re = null;
        try {
          re = new RegExp(match, 'i');
        } catch (e) {
          re = null;
        }
        const rows = Array.from(document.querySelectorAll('tr[data-plugin]'));
        return rows
          .map((tr) => {
            const key = tr.getAttribute('data-plugin') || '';
            const active = tr.classList.contains('active');
            if (!active) return null;
            if (keepKey && key === keepKey) return null;
            if (re && !re.test(key)) return null;
            const link = tr.querySelector('a[href*="action=deactivate"]');
            const href = link && link.getAttribute('href') ? link.getAttribute('href') : '';
            return href ? { key, href } : null;
          })
          .filter(Boolean);
      }, deactivateMatch, pluginKey);

      for (const d of toDeactivate) {
        await ensureLoggedIn('https://ki-toolcheck.de/wp-admin/plugins.php?plugin_status=all');
        const targetUrl = /^https?:\/\//i.test(d.href) ? d.href : new URL(d.href, 'https://ki-toolcheck.de/wp-admin/').toString();
        await page.goto(targetUrl, { waitUntil: 'networkidle2' });
        const notice = await readAdminNotice();
        if (notice) process.stdout.write(`Deactivation notice (${d.key}): ${notice}\n`);
      }
    }

    if (!skipUpload) {
      await ensureLoggedIn('https://ki-toolcheck.de/wp-admin/plugin-install.php?tab=upload');

      const fileSelectors = ['#pluginzip', 'input[type="file"]', 'input[name="pluginzip"]'];
      let fileInput = null;
      for (const sel of fileSelectors) {
        fileInput = await page.$(sel);
        if (fileInput) break;
      }
      if (!fileInput) {
        await page.screenshot({ path: path.join(__dirname, '..', 'puppeteer_plugin_upload_error.png'), fullPage: true });
        throw new Error(`Upload form not found (missing file input). Current URL: ${page.url()}`);
      }
      await fileInput.uploadFile(zipPath);

      await page.click('#install-plugin-submit');
      await page.waitForNavigation({ waitUntil: 'networkidle2' });
      await page.screenshot({ path: path.join(__dirname, '..', 'puppeteer_plugin_install_result.png'), fullPage: true });
      process.stdout.write(`After install URL: ${page.url()}\n`);

      const installNotice = await page.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('.notice, .error, #message')).slice(0, 4);
        const text = nodes.map((n) => (n && n.textContent ? n.textContent.trim() : '')).filter(Boolean).join(' | ');
        return text || '';
      });
      process.stdout.write(`Install notice: ${installNotice || '(none)'}\n`);

      const replaceButton =
        (await page.$('input[name="upgrade-plugin"].button-primary')) ||
        (await page.$('input[name="upgrade-plugin"]')) ||
        (await page.$('.button-primary[value*="Replace"]')) ||
        (await page.$('.button-primary[value*="ersetzen"]')) ||
        (await page.$('.button-primary[value*="Ersetzen"]'));
      if (replaceButton) {
        await replaceButton.click();
        try {
          await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 });
        } catch (e) {}
        const afterReplace = await readAdminNotice();
        if (afterReplace) process.stdout.write(`Replace notice: ${afterReplace}\n`);
      }
      if (!replaceButton) {
        const clickedByText = await page.evaluate(() => {
          const els = Array.from(document.querySelectorAll('a.button-primary, button.button-primary, input.button-primary'));
          const hit = els.find((el) => {
            const t = (el.textContent || el.value || '').toString().toLowerCase();
            return t.includes('replace') || t.includes('ersetzen');
          });
          if (!hit) return false;
          hit.click();
          return true;
        });
        if (clickedByText) {
          try {
            await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 });
          } catch (e) {}
          const afterReplace = await readAdminNotice();
          if (afterReplace) process.stdout.write(`Replace notice: ${afterReplace}\n`);
        }
      }

      const activateButton = await page.$('a.button-primary[href*=\"action=activate\"], a.button-primary[href*=\"action=activate&\"]');
      if (activateButton) {
        await activateButton.click();
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
      }
    }

    await ensureLoggedIn('https://ki-toolcheck.de/wp-admin/plugins.php?plugin_status=all');

    const candidates = await page.evaluate((match) => {
      const keys = Array.from(document.querySelectorAll('tr[data-plugin]'))
        .map((tr) => tr.getAttribute('data-plugin') || '')
        .filter(Boolean);
      try {
        const re = new RegExp(match, 'i');
        return keys.filter((k) => re.test(k));
      } catch (e) {
        return keys;
      }
    }, pluginMatch);

    const uniq = [pluginKey, ...candidates.filter((k) => k !== pluginKey)];
    const uniqDedup = Array.from(new Set(uniq));
    const variantsToTry = deactivateMatch ? [pluginKey] : uniqDedup;

    const checkKitcOk = async () => {
      await page.goto('https://ki-toolcheck.de/wp-json/kitc/v1/version', { waitUntil: 'networkidle2' });
      const bodyText = await page.evaluate(() => document.body && document.body.innerText ? document.body.innerText : '');
      try {
        const json = JSON.parse(bodyText);
        if (!json || typeof json !== 'object') return false;
        if (expectedPluginId && String(json.plugin || '') !== expectedPluginId) return false;
        return true;
      } catch (e) {
        return false;
      }
    };

    let activatedKey = null;
    for (const key of variantsToTry) {
      await ensureLoggedIn('https://ki-toolcheck.de/wp-admin/plugins.php?plugin_status=all');
      const rowSelector = `tr[data-plugin="${key}"]`;
      const row = await page.$(rowSelector);
      if (!row) {
        process.stdout.write(`Plugin row not found: ${key}\n`);
        const nearby = await page.evaluate((match) => {
          let re = null;
          try {
            re = new RegExp(match, 'i');
          } catch (e) {
            re = null;
          }
          const rows = Array.from(document.querySelectorAll('tr[data-plugin]'));
          return rows
            .map((tr) => {
              const k = tr.getAttribute('data-plugin') || '';
              if (re && !re.test(k)) return null;
              return { key: k, active: tr.classList.contains('active') };
            })
            .filter(Boolean);
        }, pluginMatch);
        if (nearby && nearby.length) process.stdout.write(`Matching rows: ${JSON.stringify(nearby)}\n`);
        continue;
      }

      const isActive = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return !!(el && el.classList.contains('active'));
      }, rowSelector);

      if (!isActive) {
        const enabled = await page.evaluate((sel) => {
          const el = document.querySelector(sel);
          if (!el) return false;
          return !el.classList.contains('inactive') || !!el.querySelector('a[href*="action=activate"]');
        }, rowSelector);
        if (!enabled) {
          process.stdout.write(`Plugin appears inactive/disabled in list: ${key}\n`);
          continue;
        }
        const activateSel = `${rowSelector} a[href*="action=activate"]`;
        const act = await page.$(activateSel);
        if (!act) {
          process.stdout.write(`No activate link for: ${key}\n`);
          continue;
        }
        await act.click();
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
        const notice = await readAdminNotice();
        if (notice) process.stdout.write(`Activation notice (${key}): ${notice}\n`);
      }

      const ok = await checkKitcOk();
      if (ok) {
        activatedKey = key;
        break;
      }
    }

    if (!activatedKey) {
      throw new Error(
        `Could not activate plugin variant that serves /wp-json/kitc/v1/version. Variants tried: ${variantsToTry.join(', ')}`
      );
    }
    process.stdout.write(`Active plugin variant: ${activatedKey}\n`);

    process.stdout.write('Plugin upload flow finished.\n');
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
