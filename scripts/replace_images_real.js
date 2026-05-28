const fs = require('fs');
const https = require('https');
const path = require('path');
const os = require('os');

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

async function fetchRealImage(keyword, outputPath) {
  return new Promise((resolve, reject) => {
    // LoremFlickr redirects to a real image from Flickr matching the keyword
    const url = `https://loremflickr.com/1200/630/${keyword},technology/all`;
    
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const redirectUrl = new URL(res.headers.location, 'https://loremflickr.com').toString();
        https.get(redirectUrl, (imgRes) => {
          const file = fs.createWriteStream(outputPath);
          imgRes.pipe(file);
          file.on('finish', () => { file.close(); resolve(outputPath); });
        }).on('error', reject);
      } else {
        const file = fs.createWriteStream(outputPath);
        res.pipe(file);
        file.on('finish', () => { file.close(); resolve(outputPath); });
      }
    }).on('error', reject);
  });
}

async function uploadMedia(filePath, title) {
  return new Promise((resolve, reject) => {
    const fileData = fs.readFileSync(filePath);
    const filename = path.basename(filePath);
    
    const req = https.request(`${WP_URL}/media`, {
      method: 'POST',
      headers: {
        'Authorization': WP_AUTH,
        'Content-Type': 'image/jpeg',
        'Content-Disposition': `attachment; filename="${filename}"`
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        const result = JSON.parse(data);
        if (result.id) resolve(result.id);
        else reject(new Error(data));
      });
    });
    req.on('error', reject);
    req.write(fileData);
    req.end();
  });
}

async function updatePost(postId, mediaId) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ featured_media: mediaId });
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
  console.log('Fetching all posts...');
  const posts = await getAllPosts();
  console.log(`Found ${posts.length} posts.`);
  
  for (const post of posts) {
    console.log(`\nProcessing: "${post.title.rendered}"`);
    
    // Choose keyword based on category/title
    let keyword = 'laptop';
    if (post.title.rendered.toLowerCase().includes('video')) keyword = 'video';
    if (post.title.rendered.toLowerCase().includes('schreib') || post.title.rendered.toLowerCase().includes('text')) keyword = 'writing';
    if (post.title.rendered.toLowerCase().includes('design') || post.title.rendered.toLowerCase().includes('canva')) keyword = 'design';
    
    const tempPath = path.join(os.tmpdir(), `real_image_${post.id}.jpg`);
    
    try {
      console.log(`  -> Fetching real photo for keyword: ${keyword}...`);
      await fetchRealImage(keyword, tempPath);
      
      console.log(`  -> Uploading to WordPress...`);
      const mediaId = await uploadMedia(tempPath, post.title.rendered);
      
      console.log(`  -> Attaching media ID ${mediaId} to post...`);
      await updatePost(post.id, mediaId);
      
      console.log(`  ✅ Done!`);
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      
    } catch (e) {
      console.error(`  ❌ Error:`, e.message);
    }
  }
  console.log('\nAll done!');
}

run();
