const https = require('https');
const fs = require('fs');
const path = require('path');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function apiRequest(method, endpoint, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${WP_URL}/${endpoint}`);
    const opts = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method,
      headers: { 'Authorization': WP_AUTH, ...headers }
    };
    const req = https.request(opts, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function uploadMedia(filePath, fileName) {
  const fileData = fs.readFileSync(filePath);
  const res = await apiRequest('POST', 'media', fileData, {
    'Content-Type': 'image/jpeg',
    'Content-Disposition': `attachment; filename="${fileName}"`
  });
  if (res.status === 201) {
    return JSON.parse(res.data).id;
  }
  console.log(`Failed to upload ${fileName}`, res.status, res.data);
  return null;
}

async function run() {
  const imageMap = {
    'Jasper': [
      'C:\\\\Users\\\\Administrator\\\\Documents\\\\GitHub\\\\IncomeAutomation\\\\downloads\\\\jasper_pro.jpg'
    ],
    'HeyGen': [
      'C:\\\\Users\\\\Administrator\\\\Documents\\\\GitHub\\\\IncomeAutomation\\\\downloads\\\\heygen_pro.jpg'
    ],
    'ElevenLabs': [
      'C:\\\\Users\\\\Administrator\\\\Documents\\\\GitHub\\\\IncomeAutomation\\\\downloads\\\\elevenlabs_pro.jpg'
    ]
  };

  console.log('Uploading all images...');
  const mediaIds = {};
  for (const tool in imageMap) {
    mediaIds[tool] = [];
    for (let i = 0; i < imageMap[tool].length; i++) {
      const id = await uploadMedia(imageMap[tool][i], `${tool.toLowerCase()}_prod_${i+1}.png`);
      if (id) mediaIds[tool].push(id);
    }
  }

  console.log('Fetching posts...');
  const postsRes = await apiRequest('GET', 'posts?per_page=100');
  const posts = JSON.parse(postsRes.data);

  const counters = { 'Jasper': 0, 'HeyGen': 0, 'ElevenLabs': 0 };

  for (const post of posts) {
    let toolMatch = null;
    if (post.title.rendered.includes('Jasper')) toolMatch = 'Jasper';
    else if (post.title.rendered.includes('HeyGen')) toolMatch = 'HeyGen';
    else if (post.title.rendered.includes('ElevenLabs')) toolMatch = 'ElevenLabs';

    if (toolMatch && mediaIds[toolMatch].length > 0) {
      const index = counters[toolMatch] % mediaIds[toolMatch].length;
      const mediaId = mediaIds[toolMatch][index];
      console.log(`Setting media ${mediaId} for post ${post.id} (${post.title.rendered})`);
      await apiRequest('POST', `posts/${post.id}`, JSON.stringify({ featured_media: mediaId }), { 'Content-Type': 'application/json' });
      counters[toolMatch]++;
    }
  }

  console.log('✅ All images replaced!');
}

run();
