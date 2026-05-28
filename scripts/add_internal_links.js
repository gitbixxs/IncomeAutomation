const https = require('https');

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

const internalLinks = {
  'Jasper': { title: 'HeyGen Test: KI-Videos einfach erstellen', link: 'https://ki-toolcheck.de/heygen-test-erfahrungen-2026-ai-videos-mit-realistischen-avataren/' },
  'HeyGen': { title: 'Jasper AI Test: Die beste KI für deine Texte', link: 'https://ki-toolcheck.de/jasper-ai-test-deutsch-2026-ist-es-das-beste-ki-tool-fuer-content-creators/' },
  'ElevenLabs': { title: 'HeyGen Video-Tool: Realistische Avatare im Test', link: 'https://ki-toolcheck.de/heygen-kostenlos-nutzen-ai-video-tool-im-test/' }
};

async function run() {
  console.log('Adding internal links...');
  const posts = await getPosts();

  for (const post of posts) {
    let content = post.content.rendered;
    let added = false;

    for (const [key, info] of Object.entries(internalLinks)) {
      if (post.title.rendered.includes(key) && !content.includes(info.link)) {
        const linkHtml = `
<!-- wp:paragraph -->
<p><strong>Passend dazu:</strong> <a href="${info.link}">${info.title}</a></p>
<!-- /wp:paragraph -->`;
        content = linkHtml + content; // Prepend for visibility
        added = true;
      }
    }

    if (added) {
      console.log(`Updating post ${post.id}: ${post.title.rendered}`);
      await updatePost(post.id, content);
    }
  }
  console.log('Internal linking done!');
}

run();
