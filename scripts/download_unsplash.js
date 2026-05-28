const https = require('https');
const fs = require('fs');
const path = require('path');

const urls = {
  'jasper_pro.jpg': 'https://unsplash.com/photos/VWcPlbHglYc/download?force=true',
  'heygen_pro.jpg': 'https://unsplash.com/photos/2bZnaKfM2JA/download?force=true',
  'elevenlabs_pro.jpg': 'https://unsplash.com/photos/c1ZN57GfDB0/download?force=true'
};

const downloadDir = path.join(process.cwd(), 'downloads');
if (!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir);

async function download(name, url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode === 302) {
        return download(name, res.headers.location).then(resolve).catch(reject);
      }
      const file = fs.createWriteStream(path.join(downloadDir, name));
      res.pipe(file);
      file.on('finish', () => {
        file.close();
        console.log(`Downloaded ${name}`);
        resolve();
      });
    }).on('error', reject);
  });
}

async function run() {
  for (const name in urls) {
    await download(name, urls[name]);
  }
  console.log('All downloads finished!');
}

run();
