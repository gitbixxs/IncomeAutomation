/**
 * add_unsplash_to_workflow.js
 * 
 * Adds an automatic Unsplash featured image node to the 
 * SEO Article Generator workflow.
 * 
 * New node: "Beitragsbild setzen (Unsplash)"
 * - Searches Unsplash for a high-quality photo matching the tool name
 * - Downloads the image
 * - Uploads it to WordPress media library
 * - Sets it as the featured image on the published post
 * - Triggers Unsplash download tracking (API compliance)
 */

const fs = require('fs');
const path = require('path');

const WF_PATH = path.join(__dirname, '..', 'workflows', 'seo_article_generator.json');
const wf = JSON.parse(fs.readFileSync(WF_PATH, 'utf8'));

// ============================================================
// 1. CREATE THE UNSPLASH CODE NODE
// ============================================================

const unsplashCode = `
const https = require('https');

// Get data from previous nodes
const postId = $('Auf WordPress veröffentlichen').item.json.id;
const toolName = $('Artikel parsen').item.json.toolName || $('Nächstes Keyword').item.json['Tool Name'] || 'AI Tool';
const toolCategory = $('Tool-Daten laden').item.json['Category'] || 'AI';
const articleTitle = $('Artikel parsen').item.json.title || '';

// Configuration
const UNSPLASH_KEY = 'YOUR_UNSPLASH_ACCESS_KEY';
const WP_AUTH = 'Basic Qml6UHVuazcyOlpCOWMgM293cyBSU2tpIE1ROEEgSkl2VSBJbmQ1';

// Helper: HTTPS request with redirect support
function httpsReq(opts, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(opts, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const redir = new URL(res.headers.location);
        return httpsReq({
          hostname: redir.hostname,
          path: redir.pathname + redir.search,
          method: 'GET',
          headers: opts.headers || {}
        }).then(resolve).catch(reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        data: Buffer.concat(chunks)
      }));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => { req.destroy(); reject(new Error('Timeout')); });
    if (body) req.write(body);
    req.end();
  });
}

// Build smart search queries (try specific first, then broader)
const queries = [
  toolName + ' software app',
  toolCategory + ' technology digital',
  'AI technology software modern'
];

let photo = null;

for (const q of queries) {
  const searchRes = await httpsReq({
    hostname: 'api.unsplash.com',
    path: '/search/photos?query=' + encodeURIComponent(q) + '&per_page=1&orientation=landscape',
    method: 'GET',
    headers: { 'Authorization': 'Client-ID ' + UNSPLASH_KEY }
  });

  const searchData = JSON.parse(searchRes.data.toString());
  if (searchData.results && searchData.results.length > 0) {
    photo = searchData.results[0];
    break;
  }
}

if (!photo) {
  // No image found at all — skip silently, post remains without image
  return [{ json: { postId, featuredMediaId: null, note: 'No matching Unsplash photo found' } }];
}

// Download the image (regular = 1080px wide, perfect for featured images)
const imageUrl = new URL(photo.urls.regular);
const imgRes = await httpsReq({
  hostname: imageUrl.hostname,
  path: imageUrl.pathname + imageUrl.search,
  method: 'GET'
});

const imageBuffer = imgRes.data;

// Upload to WordPress Media Library
const slug = toolName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '');
const filename = slug + '-unsplash-featured.jpg';

const uploadRes = await httpsReq({
  hostname: 'ki-toolcheck.de',
  path: '/wp-json/wp/v2/media',
  method: 'POST',
  headers: {
    'Authorization': WP_AUTH,
    'Content-Type': 'image/jpeg',
    'Content-Disposition': 'attachment; filename="' + filename + '"',
    'Content-Length': imageBuffer.length
  }
}, imageBuffer);

const mediaData = JSON.parse(uploadRes.data.toString());
if (!mediaData.id) {
  return [{ json: { postId, error: 'WordPress upload failed', detail: uploadRes.data.toString().substring(0, 300) } }];
}

// Set as Featured Image on the post
const updatePayload = JSON.stringify({
  featured_media: mediaData.id
});

await httpsReq({
  hostname: 'ki-toolcheck.de',
  path: '/wp-json/wp/v2/posts/' + postId,
  method: 'POST',
  headers: {
    'Authorization': WP_AUTH,
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(updatePayload)
  }
}, updatePayload);

// Trigger Unsplash download tracking (API guideline compliance)
if (photo.links && photo.links.download_location) {
  try {
    const dlUrl = new URL(photo.links.download_location);
    const sep = dlUrl.search ? '&' : '?';
    await httpsReq({
      hostname: dlUrl.hostname,
      path: dlUrl.pathname + dlUrl.search + sep + 'client_id=' + UNSPLASH_KEY,
      method: 'GET'
    });
  } catch (e) {
    // Non-critical, ignore errors
  }
}

return [{
  json: {
    postId: postId,
    featuredMediaId: mediaData.id,
    imageUrl: photo.urls.regular,
    photographer: photo.user.name,
    photographerUrl: photo.user.links.html,
    unsplashPageUrl: photo.links.html,
    filename: filename
  }
}];
`.trim();

const unsplashNode = {
  parameters: {
    jsCode: unsplashCode
  },
  type: "n8n-nodes-base.code",
  typeVersion: 2,
  position: [1540, 300],
  id: "unsplash-featured-image",
  name: "Beitragsbild setzen (Unsplash)"
};

// ============================================================
// 2. REMOVE OLD NODE IF EXISTS, THEN ADD
// ============================================================
const existingIdx = wf.nodes.findIndex(n => n.name === 'Beitragsbild setzen (Unsplash)');
if (existingIdx !== -1) {
  wf.nodes.splice(existingIdx, 1);
  console.log('⚠️  Removed existing Unsplash node (will be re-added)');
}

wf.nodes.push(unsplashNode);
console.log('✅ Added "Beitragsbild setzen (Unsplash)" Code node');

// ============================================================
// 3. SHIFT DOWNSTREAM NODES TO MAKE ROOM
// ============================================================
const nodesToShift = ['Keyword als Published markieren', 'Telegram Benachrichtigung'];
wf.nodes.forEach(n => {
  if (nodesToShift.includes(n.name)) {
    n.position[0] += 220; // shift right
  }
});
console.log('✅ Shifted downstream nodes to make room');

// ============================================================
// 4. UPDATE CONNECTIONS
// ============================================================

// "Auf WordPress veröffentlichen" now connects to the new Unsplash node
wf.connections['Auf WordPress veröffentlichen'] = {
  main: [[{
    node: 'Beitragsbild setzen (Unsplash)',
    type: 'main',
    index: 0
  }]]
};

// The Unsplash node connects to "Keyword als Published markieren"
wf.connections['Beitragsbild setzen (Unsplash)'] = {
  main: [[{
    node: 'Keyword als Published markieren',
    type: 'main',
    index: 0
  }]]
};

console.log('✅ Updated connections:');
console.log('   Auf WordPress veröffentlichen → Beitragsbild setzen (Unsplash) → Keyword als Published markieren');

// ============================================================
// 5. UPDATE INFO STICKY NOTE
// ============================================================
const infoNote = wf.nodes.find(n => n.name === 'Info');
if (infoNote) {
  infoNote.parameters.content = '## 📝 SEO Artikel Generator\n\nGeneriert automatisch SEO-optimierte KI-Tool-Reviews und veröffentlicht sie auf ki-toolcheck.de.\n\n**Flow:** Keyword aus DB → Tool-Daten laden → KI-Artikel generieren → WordPress veröffentlichen → **Unsplash Beitragsbild** → Status updaten → Telegram Benachrichtigung';
  console.log('✅ Updated Info sticky note');
}

// ============================================================
// SAVE
// ============================================================
fs.writeFileSync(WF_PATH, JSON.stringify(wf, null, 2), 'utf8');
console.log('\n🎉 Workflow saved!');
console.log('📊 Total nodes: ' + wf.nodes.length);
console.log('\n⚠️  WICHTIG: Du musst noch deinen Unsplash Access Key eintragen!');
console.log('   1. Gehe zu https://unsplash.com/developers');
console.log('   2. Erstelle eine neue App (kostenlos, 2 Minuten)');
console.log('   3. Kopiere den "Access Key"');
console.log('   4. Im n8n-Editor: Doppelklicke auf "Beitragsbild setzen (Unsplash)"');
console.log('   5. Ersetze YOUR_UNSPLASH_ACCESS_KEY durch deinen echten Key');
