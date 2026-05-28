const https = require('https');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');
const PAGE_ID = 485;

async function apiRequest(method, endpoint, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${WP_URL}/${endpoint}`);
    const opts = {
      hostname: url.hostname, path: url.pathname + url.search,
      method, headers: { 'Authorization': WP_AUTH }
    };
    
    if (body) {
      opts.headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
      opts.headers['Content-Length'] = Buffer.byteLength(body);
    }

    const req = https.request(opts, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch(e) { reject(new Error('Parse err: ' + data.substring(0, 200))); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function run() {
  console.log(`Fetching Startseite (ID: ${PAGE_ID})...`);
  const page = await apiRequest('GET', `pages/${PAGE_ID}?context=edit`);
  
  if (!page || !page.content) {
    return console.log("Failed to fetch page.", page);
  }

  let content = page.content.raw;
  
  // Replace texts
  content = content.replace(/The Ultimate Smart Home Dashboard\./g, 'KI-ToolCheck');
  content = content.replace(/Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt\./g, 'Die besten KI-Tools im ehrlichen Praxis-Test');
  content = content.replace(/Try for free/g, 'Zu den Tests');
  
  // Remove the 'Watch video' button by finding its HTML/block
  // We'll leave it for now if regex is too risky, or replace it with empty.
  
  // Keep only the first Row Layout
  // The content starts with <!-- wp:kadence/rowlayout
  // The next section starts with another <!-- wp:kadence/rowlayout
  const parts = content.split('<!-- wp:kadence/rowlayout');
  if (parts.length > 2) {
    // parts[0] is empty or whitespace
    // parts[1] is the hero section
    // we drop parts[2] onwards
    console.log("Removing", parts.length - 2, "extra sections below hero.");
    content = '<!-- wp:kadence/rowlayout' + parts[1];
  }

  // Append a Post Grid block
  const postGridBlock = `
<!-- wp:kadence/posts {"uniqueID":"kitc-posts","columns":3,"layout":"grid","postType":"post","displayImage":true,"displayTitle":true,"displayExcerpt":true,"displayReadMore":true,"readMoreText":"Zum Testbericht"} -->
<div class="wp-block-kadence-posts"><div class="kadence-posts-wrapper"></div></div>
<!-- /wp:kadence/posts -->`;

  content += postGridBlock;

  console.log("Updating page...");
  const updated = await apiRequest('POST', `pages/${PAGE_ID}`, { content });
  console.log("✅ Updated Startseite! URL:", updated.link);
}

run();
