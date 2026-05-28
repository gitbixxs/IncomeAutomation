const https = require('https');
const fs = require('fs');
const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');
const PAGE_ID = 485;

async function run() {
  const url = new URL(`${WP_URL}/pages/${PAGE_ID}?context=edit`);
  const opts = { hostname: url.hostname, path: url.pathname + url.search, headers: { 'Authorization': WP_AUTH } };
  https.get(opts, res => {
    let data = '';
    res.on('data', c => data += c);
    res.on('end', () => {
      const page = JSON.parse(data);
      fs.writeFileSync('page485.txt', page.content.raw);
      console.log('Saved to page485.txt');
    });
  });
}
run();
