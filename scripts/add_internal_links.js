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

async function getPosts() {
  return new Promise((resolve) => {
    https.get(`${WP_URL}/posts?per_page=100&context=edit`, { headers: { 'Authorization': wpAuth() } }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
  });
}

async function updatePost(postId, content) {
  return new Promise((resolve) => {
    const url = new URL(`${WP_URL}/posts/${postId}`);
    const opts = {
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Authorization': wpAuth(),
        'Content-Type': 'application/json'
      }
    };
    const req = https.request(opts, res => {
      resolve(res.statusCode);
    });
    req.write(JSON.stringify({ content }));
    req.end();
  });
}

function buildRelatedByCategory(posts) {
  const map = new Map();
  for (const p of posts) {
    const cats = Array.isArray(p.categories) ? p.categories : [];
    for (const c of cats) {
      const arr = map.get(c) || [];
      arr.push(p);
      map.set(c, arr);
    }
  }
  for (const [c, arr] of map.entries()) {
    arr.sort((a, b) => (b.modified_gmt || b.date_gmt || '').localeCompare(a.modified_gmt || a.date_gmt || ''));
    map.set(c, arr);
  }
  return map;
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

function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function findAffiliateTool(affiliateTools, post) {
  const title = normalizeName(stripHtml(post.title && post.title.rendered));
  if (!title) return null;
  for (const t of affiliateTools) {
    const name = normalizeName(t.name);
    if (!name) continue;
    if (title.includes(name)) return t;
  }
  return null;
}

function buildAlternativesBlock(tool, slugToLink) {
  const alts = Array.isArray(tool.alternatives) ? tool.alternatives.slice(0, 3) : [];
  if (!alts.length) return '';

  const aSlug = toSlug(tool.name);
  const items = [];
  for (const alt of alts) {
    const bSlug = toSlug(alt);
    const s1 = `${aSlug}-vs-${bSlug}`;
    const s2 = `${bSlug}-vs-${aSlug}`;
    const link = slugToLink.get(s1) || slugToLink.get(s2) || `/ki-toolfinder/`;
    items.push(`<li><a href="${link}">${stripHtml(tool.name)} vs ${stripHtml(alt)} – Vergleich</a></li>`);
  }

  return (
    '\n<!-- wp:group -->\n' +
    '<div class="wp-block-group" data-kitc="alternatives">' +
    '<!-- wp:heading {"level":3} -->\n' +
    '<h3 class="wp-block-heading">Alternativen & Vergleiche</h3>\n' +
    '<!-- /wp:heading -->\n' +
    '<!-- wp:list -->\n' +
    '<ul>\n' +
    items.join('\n') +
    '\n</ul>\n' +
    '<!-- /wp:list -->\n' +
    '<!-- wp:paragraph -->\n' +
    '<p>Mehr Tools findest du im <a href="/ki-toolfinder/">KI-Tools Finder</a>.</p>\n' +
    '<!-- /wp:paragraph -->\n' +
    '</div>\n' +
    '<!-- /wp:group -->\n'
  );
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  console.log('Adding internal links...');
  const posts = await getPosts();
  const byCat = buildRelatedByCategory(posts);
  const slugToLink = new Map(posts.filter((p) => p && p.slug && p.link).map((p) => [String(p.slug), String(p.link)]));

  const affiliateCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));
  const affiliateTools = Array.isArray(affiliateCfg.tools) ? affiliateCfg.tools : [];

  for (const post of posts) {
    const contentRaw = post.content && typeof post.content.raw === 'string' ? post.content.raw : '';
    if (!contentRaw) continue;
    const hasRelated = contentRaw.includes('data-kitc="related"');
    const hasAlternatives = contentRaw.includes('data-kitc="alternatives"');
    if (hasRelated && hasAlternatives) continue;

    let content = contentRaw;

    if (!hasAlternatives) {
      const tool = findAffiliateTool(affiliateTools, post);
      if (tool) {
        const altBlock = buildAlternativesBlock(tool, slugToLink);
        if (altBlock) content += altBlock;
      }
    }

    if (!hasRelated) {
      const cats = Array.isArray(post.categories) ? post.categories : [];
      const firstCat = cats.length ? cats[0] : null;
      const relatedCandidates = firstCat ? (byCat.get(firstCat) || []) : [];
      const related = relatedCandidates.filter(p => p.id !== post.id && p.link).slice(0, 3);
      if (related.length) {
        const block =
          '\n<!-- wp:group -->\n' +
          '<div class="wp-block-group" data-kitc="related">' +
          '<!-- wp:heading {"level":3} -->\n' +
          '<h3 class="wp-block-heading">Weitere passende Reviews</h3>\n' +
          '<!-- /wp:heading -->\n' +
          '<!-- wp:list -->\n' +
          '<ul>\n' +
          related.map(r => `  <li><a href="${r.link}">${(r.title && r.title.rendered ? r.title.rendered.replace(/<[^>]+>/g, '').trim() : 'Zum Review')}</a></li>`).join('\n') +
          '\n</ul>\n' +
          '<!-- /wp:list -->' +
          '</div>\n' +
          '<!-- /wp:group -->\n';
        content += block;
      }
    }

    if (content === contentRaw) continue;
    console.log(`Updating post ${post.id}: ${post.title && post.title.rendered ? post.title.rendered.replace(/<[^>]+>/g, '').trim() : ''}`);
    await updatePost(post.id, content);
  }
  console.log('Internal linking done!');
}

run();
