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
    const bodyStr = body === undefined ? null : JSON.stringify(body);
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
            if (!text) return resolve(null);
            try {
              resolve(JSON.parse(text));
            } catch (e) {
              reject(new Error(`Parse error (${res.statusCode}): ${text.slice(0, 300)}`));
            }
            return;
          }
          reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 600)}`));
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout')));
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function normalizeName(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, '');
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

function splitList(s) {
  if (!s) return [];
  return String(s)
    .split(/,|;|\n/g)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 6);
}

function buildTools() {
  const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'tools_snapshot.json'), 'utf8'));
  const affiliateCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));

  const snapshotTools = Array.isArray(snapshot.tools) ? snapshot.tools : [];
  const affiliateTools = Array.isArray(affiliateCfg.tools) ? affiliateCfg.tools : [];

  const affiliateByName = new Map();
  for (const t of affiliateTools) {
    affiliateByName.set(normalizeName(t.name), t);
  }

  const tools = [];
  for (const t of snapshotTools) {
    const name = t['Name'];
    if (!name) continue;
    const extra = affiliateByName.get(normalizeName(name)) || null;

    const slug = extra && extra.slug ? String(extra.slug) : toSlug(name);
    const category = t['Category'] || (extra ? extra.category : '');
    const website = t['Website'] || (extra ? extra.website : '');
    const affiliateUrl = (t['Affiliate Link'] && String(t['Affiliate Link']).trim()) || website;

    tools.push({
      name,
      slug,
      category: category || '',
      website: website || '',
      affiliateUrl,
      price: t['Price'] || (extra ? extra.price : ''),
      rating: typeof t['Rating'] === 'number' ? t['Rating'] : Number(extra ? extra.rating : t['Rating']),
      pros: splitList(t['Pros'] || (extra ? extra.pros : '')),
      cons: splitList(t['Cons'] || (extra ? extra.cons : '')),
      alternatives: Array.isArray(extra && extra.alternatives) ? extra.alternatives.slice(0, 4) : [],
      commission: extra ? extra.commission : '',
      cookieDuration: extra ? extra.cookieDuration : '',
      targetAudience: extra ? extra.targetAudience : '',
    });
  }

  tools.sort((a, b) => {
    const ar = Number.isFinite(a.rating) ? a.rating : 0;
    const br = Number.isFinite(b.rating) ? b.rating : 0;
    if (br !== ar) return br - ar;
    return a.name.localeCompare(b.name);
  });

  return tools;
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

function findReviewUrlForTool(posts, toolName) {
  const n = normalizeName(toolName);
  const byTitle = posts.find((p) => normalizeName(stripHtml(p.title && p.title.rendered)) === n);
  if (byTitle && byTitle.link) return byTitle.link;

  const byIncludes = posts.find((p) => normalizeName(stripHtml(p.title && p.title.rendered)).includes(n));
  if (byIncludes && byIncludes.link) return byIncludes.link;

  return '';
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function toolFinderPageHtml(tools) {
  const categories = Array.from(new Set(tools.map((t) => t.category).filter(Boolean))).sort((a, b) => a.localeCompare(b));

  const css =
    '<style>' +
    'body.page-id-741 h1:not(.kitc-tools-h1),body.page-id-742 h1:not(.kitc-tools-h1){display:none!important}' +
    'body.page-id-741 .page-entry-title,body.page-id-742 .page-entry-title{text-align:left!important}' +
    'body.page-id-741 .page-entry-title .bs-breadcrumb-section .breadcrumb,body.page-id-742 .page-entry-title .bs-breadcrumb-section .breadcrumb{justify-content:flex-start!important}' +
    'body.page-id-741 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"],body.page-id-742 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"]{width:100%!important;display:flex!important;justify-content:flex-start!important}' +
    'body.page-id-741 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail,body.page-id-742 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail{justify-content:flex-start!important}' +
    '.kitc-tools-wrap{max-width:1200px;margin:0 auto;padding:8px 14px;font-family:Inter,system-ui,sans-serif}' +
    '.kitc-tools-head{margin:8px 0 18px}' +
    '.kitc-tools-head h1{margin:0 0 6px;font-size:2rem;line-height:1.1;font-weight:900}' +
    '.kitc-tools-head p{margin:0;color:#475569;max-width:72ch}' +
    '.kitc-tools-controls{display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;gap:10px;margin:18px 0}' +
    '.kitc-tools-controls input,.kitc-tools-controls select{width:100%;padding:12px 12px;border:1px solid #e2e8f0;background:#fff;color:#0f172a;outline:none;border-radius:0}' +
    '.kitc-tools-controls input:focus,.kitc-tools-controls select:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.18)}' +
    '.kitc-tools-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}' +
    '.kitc-tool{background:#fff;border:1px solid #e2e8f0;border-radius:0;box-shadow:0 8px 20px rgba(0,0,0,.04);padding:16px;display:flex;flex-direction:column;gap:10px}' +
    '.kitc-tool-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}' +
    '.kitc-tool-title{margin:0;font-size:1.08rem;line-height:1.25;font-weight:900}' +
    '.kitc-tool-cat{margin:2px 0 0;font-size:.85rem;color:#475569}' +
    '.kitc-tool-score{border:1px solid rgba(5,117,230,.18);background:rgba(5,117,230,.08);padding:8px 10px;font-weight:900;white-space:nowrap;border-radius:0}' +
    '.kitc-tool-meta{display:flex;flex-wrap:wrap;gap:8px;color:#334155;font-size:.92rem}' +
    '.kitc-chip{display:inline-flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;padding:7px 9px;border-radius:0}' +
    '.kitc-tool-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:2px}' +
    '.kitc-btn{display:inline-flex;align-items:center;justify-content:center;padding:10px 12px;border-radius:0;text-decoration:none;font-weight:900}' +
    '.kitc-btn-primary{background:#0f172a;color:#fff!important}' +
    '.kitc-btn-secondary{background:#f8fafc;border:1px solid #e2e8f0;color:#0f172a!important}' +
    '.kitc-tools-empty{padding:18px;border:1px dashed #cbd5e1;color:#475569;background:rgba(255,255,255,.6)}' +
    '@media(max-width:960px){.kitc-tools-controls{grid-template-columns:1fr 1fr}.kitc-tools-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}' +
    '@media(max-width:640px){.kitc-tools-controls{grid-template-columns:1fr}.kitc-tools-grid{grid-template-columns:1fr}}' +
    '</style>\n';

  const data = JSON.stringify({ tools, categories });
  const safeData = escapeHtml(data);

  const html =
    `<!-- wp:html -->\n${css}` +
    `<div class="kitc-tools-wrap" data-kitc="tools-finder">` +
    `<div class="kitc-tools-head">` +
    `<h1 class="kitc-tools-h1">KI-Tools Finder</h1>` +
    `<p>Finde schnell das passende Tool nach Kategorie, Preis und Bewertung. Die Links “Tool testen” führen über unser Tracking (Affiliate) – für dich ohne Mehrkosten.</p>` +
    `</div>` +
    `<div class="kitc-tools-controls">` +
    `<input id="kitc-q" type="search" placeholder="Tool suchen (z.B. “Jasper”, “Video”, “SEO”)">` +
    `<select id="kitc-cat"><option value="">Alle Kategorien</option>${categories
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('')}</select>` +
    `<select id="kitc-min"><option value="0">Min. Bewertung</option>${[9, 8.5, 8, 7.5, 7, 6.5, 6]
      .map((v) => `<option value="${v}">${v.toFixed(1)}+</option>`)
      .join('')}</select>` +
    `<select id="kitc-sort"><option value="rating">Sortierung: Rating</option><option value="name">Sortierung: Name</option></select>` +
    `</div>` +
    `<div id="kitc-grid" class="kitc-tools-grid"></div>` +
    `<div id="kitc-empty" class="kitc-tools-empty" style="display:none">Keine Tools gefunden. Entferne Filter oder suche nach einem anderen Begriff.</div>` +
    `<script type="application/json" id="kitc-tools-data">${safeData}</script>` +
    `<script>(function(){` +
    `var elData=document.getElementById('kitc-tools-data');` +
    `if(!elData) return;` +
    `var state=JSON.parse(elData.textContent||'{}');` +
    `var tools=(state.tools||[]).slice();` +
    `var grid=document.getElementById('kitc-grid');` +
    `var empty=document.getElementById('kitc-empty');` +
    `var q=document.getElementById('kitc-q');` +
    `var cat=document.getElementById('kitc-cat');` +
    `var min=document.getElementById('kitc-min');` +
    `var sort=document.getElementById('kitc-sort');` +
    `function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');}` +
    `function norm(s){return String(s||'').toLowerCase().trim();}` +
    `function card(t){` +
    `var score=(typeof t.rating==='number'&&isFinite(t.rating))?t.rating:0;` +
    `var go='/go/'+encodeURIComponent(t.slug||'');` +
    `var review=t.reviewUrl||('/?s='+encodeURIComponent(t.name||''));` +
    `var chips=[];` +
    `if(t.price) chips.push('<span class="kitc-chip">Preis: '+esc(t.price)+'</span>');` +
    `if(t.commission) chips.push('<span class="kitc-chip">Affiliate: '+esc(t.commission)+'</span>');` +
    `return ''+` +
    `'<div class="kitc-tool">'+` +
    `'<div class="kitc-tool-top">'+` +
    `'<div><h3 class="kitc-tool-title">'+esc(t.name)+'</h3><div class="kitc-tool-cat">'+esc(t.category||'')+'</div></div>'+` +
    `'<div class="kitc-tool-score">'+score.toFixed(1)+'/10</div>'+` +
    `'</div>'+` +
    `'<div class="kitc-tool-meta">'+chips.join('')+'</div>'+` +
    `'<div class="kitc-tool-actions">'+` +
    `'<a class="kitc-btn kitc-btn-primary" href="'+esc(go)+'" target="_blank" rel="noopener noreferrer">Tool testen</a>'+` +
    `'<a class="kitc-btn kitc-btn-secondary" href="'+esc(review)+'">Review lesen</a>'+` +
    `'</div>'+` +
    `'</div>';` +
    `}` +
    `function render(){` +
    `var qv=norm(q&&q.value);` +
    `var cv=cat&&cat.value||'';` +
    `var mv=parseFloat(min&&min.value||'0')||0;` +
    `var sv=sort&&sort.value||'rating';` +
    `var filtered=tools.filter(function(t){` +
    `if(cv&&t.category!==cv) return false;` +
    `var r=(typeof t.rating==='number'&&isFinite(t.rating))?t.rating:0;` +
    `if(r<mv) return false;` +
    `if(qv){` +
    `var hay=norm((t.name||'')+' '+(t.category||'')+' '+(t.price||'')+' '+(t.targetAudience||''));` +
    `if(hay.indexOf(qv)===-1) return false;` +
    `}` +
    `return true;` +
    `});` +
    `filtered.sort(function(a,b){` +
    `if(sv==='name') return String(a.name||'').localeCompare(String(b.name||''));` +
    `var ar=(typeof a.rating==='number'&&isFinite(a.rating))?a.rating:0;` +
    `var br=(typeof b.rating==='number'&&isFinite(b.rating))?b.rating:0;` +
    `if(br!==ar) return br-ar;` +
    `return String(a.name||'').localeCompare(String(b.name||''));` +
    `});` +
    `grid.innerHTML=filtered.map(card).join('');` +
    `empty.style.display=filtered.length? 'none':'block';` +
    `}` +
    `['input','change'].forEach(function(ev){if(q) q.addEventListener(ev,render);});` +
    `if(cat) cat.addEventListener('change',render);` +
    `if(min) min.addEventListener('change',render);` +
    `if(sort) sort.addEventListener('change',render);` +
    `render();` +
    `})();</script>` +
    `</div>\n<!-- /wp:html -->`;

  return html;
}

async function upsertPageBySlug(slug, title, content) {
  const wpAuth = process.env.WP_AUTH;
  const base = 'https://ki-toolcheck.de/wp-json/wp/v2';
  const existing = await requestJson('GET', `${base}/pages?slug=${encodeURIComponent(slug)}&context=edit`, {
    Authorization: wpAuth,
  });

  if (Array.isArray(existing) && existing.length) {
    const pageId = existing[0].id;
    const updated = await requestJson('POST', `${base}/pages/${pageId}`, { Authorization: wpAuth }, { title, content, status: 'publish' });
    return { action: 'updated', id: pageId, link: updated && updated.link ? updated.link : '' };
  }

  const created = await requestJson('POST', `${base}/pages`, { Authorization: wpAuth }, { title, slug, content, status: 'publish' });
  return { action: 'created', id: created && created.id, link: created && created.link ? created.link : '' };
}

async function upsertChildPage({ parentId, slug, title, content }) {
  const wpAuth = process.env.WP_AUTH;
  const base = 'https://ki-toolcheck.de/wp-json/wp/v2';
  const existing = await requestJson('GET', `${base}/pages?slug=${encodeURIComponent(slug)}&context=edit`, {
    Authorization: wpAuth,
  });

  if (Array.isArray(existing) && existing.length) {
    const match = existing.find((p) => Number(p.parent) === Number(parentId)) || existing[0];
    const pageId = match.id;
    const updated = await requestJson(
      'POST',
      `${base}/pages/${pageId}`,
      { Authorization: wpAuth },
      { title, content, status: 'publish', parent: parentId }
    );
    return { action: 'updated', id: pageId, link: updated && updated.link ? updated.link : '' };
  }

  const created = await requestJson(
    'POST',
    `${base}/pages`,
    { Authorization: wpAuth },
    { title, slug, content, status: 'publish', parent: parentId }
  );
  return { action: 'created', id: created && created.id, link: created && created.link ? created.link : '' };
}

function toolsAliasRedirectHtml() {
  const target = 'https://ki-toolcheck.de/ki-toolfinder/';
  const css =
    '<style>' +
    'body.page-id-742 .page-entry-title-box{display:none!important}' +
    'body.page-id-742 .page-entry-title{text-align:left!important}' +
    'body.page-id-742 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"]{width:100%!important;display:flex!important;justify-content:flex-start!important}' +
    'body.page-id-742 .page-entry-title .bs-breadcrumb-section .breadcrumb{justify-content:flex-start!important}' +
    'body.page-id-742 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail{justify-content:flex-start!important}' +
    '.kitc-redirect{padding:18px 14px;background:rgba(255,255,255,.70);border:1px solid rgba(15,23,42,.08)}' +
    '.kitc-redirect h2{margin:0 0 10px;font-weight:900;font-size:1.25rem}' +
    '.kitc-redirect a{font-weight:900}' +
    '</style>\n';

  const js =
    '<script>(function(){try{var p=(location&&location.pathname)||\"\";if(p===\"/tools\"||p===\"/tools/\"){location.replace(\"' +
    target +
    '\");}}catch(e){}})();</script>\n';

  return (
    `<!-- wp:html -->\n${css}${js}<!-- /wp:html -->\n` +
    `<!-- wp:group -->\n` +
    `<div class="wp-block-group" data-kitc="tools-alias">` +
    `<div class="kitc-redirect">` +
    `<h2>Weiterleitung</h2>` +
    `<p>Der KI-Tools Finder ist umgezogen. Falls du nicht automatisch weitergeleitet wirst, nutze diesen Link: <a href="${target}">${target}</a></p>` +
    `</div>` +
    `</div>\n` +
    `<!-- /wp:group -->\n`
  );
}

async function updateGoMap(tools) {
  const wpAuth = process.env.WP_AUTH;
  const map = {};
  for (const t of tools) {
    if (!t || !t.slug || !t.affiliateUrl) continue;
    map[String(t.slug)] = String(t.affiliateUrl);
  }
  try {
    await requestJson(
      'POST',
      'https://ki-toolcheck.de/wp-json/kitc/v1/go-map',
      { Authorization: wpAuth },
      { map }
    );
    process.stdout.write(`/go Map aktualisiert. Einträge: ${Object.keys(map).length}\n`);
    return { ok: true, method: 'rest' };
  } catch (e) {
    process.stdout.write(`/go Map nicht aktualisiert (${String(e && e.message ? e.message : e)}).\n`);
    return { ok: false, method: 'rest' };
  }
}

function goRedirectPageHtml(targetUrl) {
  const safe = escapeHtml(targetUrl);
  return (
    `<!-- wp:html -->\n` +
    `<div data-kitc="go-redirect">` +
    `<p>Weiterleitung… falls nichts passiert: <a href="${safe}" rel="noopener noreferrer" target="_blank">${safe}</a></p>` +
    `<script>(function(){try{var u=${JSON.stringify(targetUrl)}; if(u){window.location.replace(u);} }catch(e){}})();</script>` +
    `</div>\n` +
    `<!-- /wp:html -->`
  );
}

async function ensureGoRedirectPages(tools) {
  const parent = await upsertPageBySlug('go', 'Go', '<!-- wp:html --><div data-kitc=\"go-index\"></div><!-- /wp:html -->');
  const parentId = parent.id;
  let changed = 0;

  for (const t of tools) {
    if (!t || !t.slug || !t.affiliateUrl) continue;
    const res = await upsertChildPage({
      parentId,
      slug: String(t.slug),
      title: `Weiterleitung: ${t.name}`,
      content: goRedirectPageHtml(t.affiliateUrl),
    });
    if (res.action === 'created' || res.action === 'updated') changed++;
  }

  process.stdout.write(`/go Redirect-Pages bereitgestellt. Parent: /go (ID ${parentId}). Entries: ${changed}\n`);
  return { ok: true, method: 'pages', parentId };
}

async function deletePageById(pageId) {
  const wpAuth = process.env.WP_AUTH;
  const base = 'https://ki-toolcheck.de/wp-json/wp/v2';
  try {
    await requestJson('DELETE', `${base}/pages/${pageId}?force=true`, { Authorization: wpAuth });
    return true;
  } catch (e) {
    return false;
  }
}

async function cleanupGoRedirectPages() {
  const wpAuth = process.env.WP_AUTH;
  const base = 'https://ki-toolcheck.de/wp-json/wp/v2';
  const parents = await requestJson('GET', `${base}/pages?slug=go&context=edit&per_page=100`, { Authorization: wpAuth });
  if (!Array.isArray(parents) || parents.length === 0) return { removed: 0 };

  let removed = 0;
  for (const parent of parents) {
    const parentId = parent.id;
    const children = await requestJson('GET', `${base}/pages?parent=${parentId}&context=edit&per_page=100`, { Authorization: wpAuth });
    if (Array.isArray(children)) {
      for (const child of children) {
        const ok = await deletePageById(child.id);
        if (ok) removed++;
      }
    }
    const okParent = await deletePageById(parentId);
    if (okParent) removed++;
  }
  process.stdout.write(`/go Redirect-Pages entfernt. Removed: ${removed}\n`);
  return { removed };
}

async function updateBaserowConfigFromEnv() {
  const url = process.env.BASEROW_URL || '';
  const token = process.env.BASEROW_TOKEN || '';
  const clickTableId = process.env.BASEROW_CLICK_TABLE_ID ? Number(process.env.BASEROW_CLICK_TABLE_ID) : 0;
  if (!url || !token || !clickTableId) return;

  const wpAuth = process.env.WP_AUTH;
  try {
    await requestJson(
      'POST',
      'https://ki-toolcheck.de/wp-json/kitc/v1/baserow-config',
      { Authorization: wpAuth },
      { url, token, clickTableId }
    );
    process.stdout.write(`Baserow Klick-Logging konfiguriert. Table: ${clickTableId}\n`);
  } catch (e) {
    process.stdout.write(`Baserow Klick-Logging nicht konfiguriert (${String(e && e.message ? e.message : e)}).\n`);
  }
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  if (!process.env.WP_AUTH) throw new Error('WP_AUTH missing in .env');

  const tools = buildTools();
  const posts = await listAllPosts();

  for (const t of tools) {
    t.reviewUrl = findReviewUrlForTool(posts, t.name);
  }

  await updateBaserowConfigFromEnv();
  const goRes = await updateGoMap(tools);
  if (!goRes.ok) {
    await ensureGoRedirectPages(tools);
  } else {
    await cleanupGoRedirectPages();
  }

  const html = toolFinderPageHtml(tools);
  const main = await upsertPageBySlug('ki-toolfinder', 'KI-Tools Finder', html);
  process.stdout.write(`Tool-Finder Seite (ki-toolfinder) ${main.action}. ID: ${main.id}. Link: ${main.link}\n`);

  const alias = await upsertPageBySlug('tools', 'KI-Tools Finder', toolsAliasRedirectHtml());
  process.stdout.write(`Tool-Finder Alias (tools) ${alias.action}. ID: ${alias.id}. Link: ${alias.link}\n`);
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});
