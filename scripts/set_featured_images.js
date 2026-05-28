const fs = require('fs');
const https = require('https');
const path = require('path');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

const images = [
  'C:/Users/Administrator/.gemini/antigravity/brain/fd6aac95-4458-412e-b086-f17c35572183/ai_featured_1_1778175655689.png',
  'C:/Users/Administrator/.gemini/antigravity/brain/fd6aac95-4458-412e-b086-f17c35572183/ai_featured_2_1778175670784.png',
  'C:/Users/Administrator/.gemini/antigravity/brain/fd6aac95-4458-412e-b086-f17c35572183/ai_featured_3_1778175684576.png'
];

async function apiRequest(method, endpoint, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint.startsWith('http') ? endpoint : `${WP_URL}/${endpoint}`);
    const opts = {
      hostname: url.hostname, path: url.pathname + url.search,
      method, headers: { ...headers, 'Authorization': WP_AUTH }
    };
    
    if (body && !Buffer.isBuffer(body)) {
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
  console.log('Uploading 3 featured images...');
  const mediaIds = [];
  
  for (const imgPath of images) {
    if (!fs.existsSync(imgPath)) {
      console.log('Missing image:', imgPath);
      continue;
    }
    const fileData = fs.readFileSync(imgPath);
    const filename = path.basename(imgPath);
    
    try {
      const media = await apiRequest('POST', 'media', {
        'Content-Type': 'image/png',
        'Content-Disposition': `attachment; filename="${filename}"`
      }, fileData);
      
      if (media.id) {
        console.log(`✅ Uploaded: ${filename} (ID: ${media.id})`);
        mediaIds.push(media.id);
      }
    } catch(e) {
      console.error('Failed to upload', filename, e);
    }
  }

  if (mediaIds.length === 0) return console.log('No images uploaded.');

  console.log('\nFetching posts...');
  const posts = await apiRequest('GET', 'posts?per_page=100');
  console.log(`Found ${posts.length} posts.`);

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const mediaId = mediaIds[i % mediaIds.length]; // cycle through images
    
    try {
      await apiRequest('POST', `posts/${post.id}`, {}, { featured_media: mediaId });
      console.log(`✅ Set featured image ${mediaId} for post "${post.title.rendered}"`);
    } catch (e) {
      console.error(`❌ Failed setting image for post ${post.id}`);
    }
  }
  console.log('\nDone!');
}

run();
