const https = require('https');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function getAllPosts() {
  return new Promise((resolve, reject) => {
    https.get(`${WP_URL}/posts?per_page=100`, { headers: { 'Authorization': WP_AUTH } }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function generateSEOExcerpt(title) {
  return new Promise((resolve, reject) => {
    const prompt = `Erstelle einen knackigen, hochgradig SEO-optimierten Untertitel (maximal 2 Sätze) auf Deutsch für den folgenden Artikel: "${title}". Der Text soll Nutzer zum Klicken animieren und die wichtigsten Keywords enthalten. Schreibe nur den fertigen Text ohne Einleitung, ohne Anführungszeichen.`;
    const url = `https://text.pollinations.ai/prompt/${encodeURIComponent(prompt)}`;
    
    https.get(url, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(data.trim()));
    }).on('error', reject);
  });
}

async function updatePostExcerpt(postId, excerpt) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ excerpt: excerpt });
    const req = https.request(`${WP_URL}/posts/${postId}`, {
      method: 'POST',
      headers: {
        'Authorization': WP_AUTH,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function run() {
  console.log('Fetching posts...');
  const posts = await getAllPosts();
  console.log(`Found ${posts.length} posts.`);
  
  for (const post of posts) {
    console.log(`\nProcessing: "${post.title.rendered}"`);
    try {
      console.log(`  -> Generating SEO Subtitle...`);
      const excerpt = await generateSEOExcerpt(post.title.rendered);
      console.log(`     "${excerpt}"`);
      
      console.log(`  -> Updating WordPress...`);
      await updatePostExcerpt(post.id, excerpt);
      
      console.log(`  ✅ Done!`);
    } catch (e) {
      console.error(`  ❌ Error:`, e.message);
    }
  }
  console.log('\nAll done!');
}

run();
