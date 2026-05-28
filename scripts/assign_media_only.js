const https = require('https');
const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function apiRequest(method, endpoint, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${WP_URL}/${endpoint}`);
    const opts = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method,
      headers: { 
        'Authorization': WP_AUTH,
        'Content-Type': 'application/json'
      }
    };
    const req = https.request(opts, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  const mediaIds = {
    'Jasper': [578],
    'HeyGen': [579],
    'ElevenLabs': [580]
  };

  console.log('Fetching posts...');
  const postsRes = await apiRequest('GET', 'posts?per_page=100');
  const posts = JSON.parse(postsRes.data);

  const counters = { 'Jasper': 0, 'HeyGen': 0, 'ElevenLabs': 0 };

  for (const post of posts) {
    let toolMatch = null;
    const title = post.title.rendered;
    if (title.includes('Jasper')) toolMatch = 'Jasper';
    else if (title.includes('HeyGen')) toolMatch = 'HeyGen';
    else if (title.includes('ElevenLabs')) toolMatch = 'ElevenLabs';

    if (toolMatch) {
      const index = counters[toolMatch] % mediaIds[toolMatch].length;
      const mediaId = mediaIds[toolMatch][index];
      console.log(`Setting media ${mediaId} for post ${post.id} (${title})`);
      await apiRequest('POST', `posts/${post.id}`, { featured_media: mediaId });
      counters[toolMatch]++;
    }
  }

  console.log('✅ All images assigned!');
}

run();
