const https = require('https');
const fs = require('fs');
const path = require('path');

const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function upload(filePath, fileName) {
  return new Promise((resolve) => {
    const stats = fs.statSync(filePath);
    const req = https.request({
      hostname: 'ki-toolcheck.de',
      path: '/wp-json/wp/v2/media',
      method: 'POST',
      headers: {
        'Authorization': WP_AUTH,
        'Content-Type': 'image/jpeg',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': stats.size
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    fs.createReadStream(filePath).pipe(req);
  });
}

async function run() {
  const files = ['jasper_pro.jpg', 'heygen_pro.jpg', 'elevenlabs_pro.jpg'];
  for (const f of files) {
    const p = path.join(process.cwd(), 'downloads', f);
    console.log(`Uploading ${f}...`);
    const res = await upload(p, f);
    console.log(res.id, res.title ? res.title.rendered : res.message);
  }
}

run();
