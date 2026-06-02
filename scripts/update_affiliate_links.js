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

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));
  const tools = config.tools;

  console.log('Fetching posts for affiliate link update...');
  const posts = await getPosts();
  console.log(`Found ${posts.length} posts.`);

  for (const post of posts) {
    let content = post.content && typeof post.content.raw === 'string' ? post.content.raw : '';
    if (!content) continue;
    let changed = false;

    for (const tool of tools) {
      // Find tool name in content or title
      const isToolPost = post.title.rendered.toLowerCase().includes(tool.name.toLowerCase());
      
      if (isToolPost) {
        const slug = tool.slug || tool.name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
        const prettyLink = `https://ki-toolcheck.de/go/${slug}`;
        
        // Replace website link
        const domain = new URL(tool.website).hostname.replace('www.', '');
        const regex = new RegExp(`https?:\\/\\/(www\\.)?${domain.replace('.', '\\.')}[^\\s"']*`, 'g');
        
        // Also catch any previously wrong slugs (like /jasperai)
        const oldSlugRegex = new RegExp(`https?:\\/\\/ki-toolcheck\\.de\\/${tool.name.toLowerCase().replace(/\s+/g, '')}`, 'g');
        const oldGoRegex = new RegExp(`https?:\\/\\/ki-toolcheck\\.de\\/go\\/[^"\\s']+`, 'g');

        if (regex.test(content) || oldSlugRegex.test(content) || oldGoRegex.test(content)) {
          content = content.replace(regex, prettyLink);
          content = content.replace(oldSlugRegex, prettyLink);
          content = content.replace(oldGoRegex, prettyLink);
          changed = true;
        }

        // Add or update a "Jetzt testen" button
        if (!content.includes('wp-block-button')) {
          const buttonHtml = `
<!-- wp:buttons {"layout":{"type":"flex","justifyContent":"center"}} -->
<div class="wp-block-buttons">
<!-- wp:button {"backgroundColor":"vivid-red","textColor":"white","style":{"border":{"radius":"0px"}}} -->
<div class="wp-block-button"><a class="wp-block-button__link has-white-color has-vivid-red-background-color has-text-color has-background wp-element-button" href="${prettyLink}" target="_blank" rel="noreferrer noopener"><strong>Jetzt ${tool.name} kostenlos testen</strong></a></div>
<!-- /wp:button -->
</div>
<!-- /wp:buttons -->`;
          content += buttonHtml;
          changed = true;
        } else {
          // Update existing button link if it was wrong
          const btnRegex = new RegExp(`href="https?:\\/\\/ki-toolcheck\\.de\\/[^"]*"`, 'g');
          if (btnRegex.test(content)) {
             // Only replace if it matches this tool's name in the button text nearby? 
             // Simpler: replace all /jasperai with /jasper in buttons
             content = content.replace(new RegExp(`https?:\\/\\/ki-toolcheck\\.de\\/${tool.name.toLowerCase().replace(/\s+/g, '')}`, 'g'), prettyLink);
             content = content.replace(new RegExp(`https?:\\/\\/ki-toolcheck\\.de\\/go\\/[^"\\s']+`, 'g'), prettyLink);
             changed = true;
          }
        }
      }
    }

    if (changed) {
      console.log(`Updating post ${post.id}: ${post.title.rendered}`);
      await updatePost(post.id, content);
    }
  }
  console.log('Affiliate links and buttons updated in all posts!');
}

run();
