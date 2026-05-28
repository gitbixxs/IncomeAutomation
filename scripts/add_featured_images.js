const fs = require('fs');
const https = require('https');
const path = require('path');
const os = require('os');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function getPostsWithoutImage() {
  return new Promise((resolve, reject) => {
    https.get(`${WP_URL}/posts?per_page=100`, { headers: { 'Authorization': WP_AUTH } }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        const posts = JSON.parse(data);
        resolve(posts.filter(p => !p.featured_media));
      });
    }).on('error', reject);
  });
}

async function generateImage(prompt, outputPath) {
  return new Promise((resolve, reject) => {
    const encodedPrompt = encodeURIComponent(prompt + ", modern, professional tech aesthetic, vibrant colors, clean, 8k resolution");
    const url = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1200&height=630&nologo=true`;
    
    https.get(url, res => {
      if (res.statusCode !== 200) {
        return reject(new Error('Failed to generate image'));
      }
      const file = fs.createWriteStream(outputPath);
      res.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve(outputPath);
      });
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
  console.log('Fetching posts without featured images...');
  const posts = await getPostsWithoutImage();
  console.log(`Found ${posts.length} posts without images.`);
  
  for (const post of posts) {
    console.log(`\nProcessing: "${post.title.rendered}"`);
    
    // Create a clean prompt from the title (strip HTML and special chars)
    const cleanTitle = post.title.rendered.replace(/&#8211;|&#8217;|[^\w\s-]/g, ' ').trim();
    const prompt = `A conceptual illustration representing ${cleanTitle}`;
    
    const tempPath = path.join(os.tmpdir(), `image_${post.id}.jpg`);
    
    try {
      console.log(`  -> Generating image from AI...`);
      await generateImage(prompt, tempPath);
      
      console.log(`  -> Uploading to WordPress...`);
      const mediaId = await uploadMedia(tempPath, cleanTitle);
      
      console.log(`  -> Attaching media ID ${mediaId} to post...`);
      await updatePost(post.id, mediaId);
      
      console.log(`  ✅ Done!`);
      
      // Clean up
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      
    } catch (e) {
      console.error(`  ❌ Error:`, e.message);
    }
  }
  console.log('\nAll done!');
}

run();
