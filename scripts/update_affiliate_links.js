const https = require('https');
const fs = require('fs');
const path = require('path');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function getPosts() {
  return new Promise((resolve) => {
    https.get(`${WP_URL}/posts?per_page=100`, { headers: { 'Authorization': WP_AUTH } }, res => {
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
        'Authorization': WP_AUTH,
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
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));
  const tools = config.tools;

  console.log('Fetching posts for affiliate link update...');
  const posts = await getPosts();
  console.log(`Found ${posts.length} posts.`);

  for (const post of posts) {
    let content = post.content.rendered;
    let changed = false;

    for (const tool of tools) {
      // Find tool name in content or title
      const isToolPost = post.title.rendered.toLowerCase().includes(tool.name.toLowerCase());
      
      if (isToolPost) {
        const slug = tool.slug || tool.name.toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');
        const prettyLink = `https://ki-toolcheck.de/${slug}`;
        
        // Replace website link
        const domain = new URL(tool.website).hostname.replace('www.', '');
        const regex = new RegExp(`https?:\\/\\/(www\\.)?${domain.replace('.', '\\.')}[^\\s"']*`, 'g');
        
        // Also catch any previously wrong slugs (like /jasperai)
        const oldSlugRegex = new RegExp(`https?:\\/\\/ki-toolcheck\\.de\\/${tool.name.toLowerCase().replace(/\s+/g, '')}`, 'g');

        if (regex.test(content) || oldSlugRegex.test(content)) {
          content = content.replace(regex, prettyLink);
          content = content.replace(oldSlugRegex, prettyLink);
          changed = true;
        }

        // Add or update a "Jetzt testen" button
        if (!content.includes('wp-block-button')) {
          const buttonHtml = `
<!-- wp:buttons {"layout":{"type":"flex","justifyContent":"center"}} -->
<div class="wp-block-buttons">
<!-- wp:button {"backgroundColor":"vivid-red","textColor":"white","style":{"border":{"radius":"8px"}}} -->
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
