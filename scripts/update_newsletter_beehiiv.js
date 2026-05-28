const https = require('https');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

async function updatePage(pageId, content) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${WP_URL}/pages/${pageId}`);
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
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write(JSON.stringify({ content }));
    req.end();
  });
}

const beehiivContent = `
<h2>KI-ToolCheck Newsletter</h2>
<p>Melde dich für unseren wöchentlichen Newsletter an und erhalte die spannendsten News aus der Welt der Künstlichen Intelligenz direkt in dein Postfach.</p>
<p>Verpasse keine neuen Tools und profitiere von unseren exklusiven Tipps zur Automatisierung.</p>
<div style="max-width: 600px; margin: 40px 0;">
  <iframe src="https://embeds.beehiiv.com/pub_48dd82d1-7b1e-4d07-a7e8-538988266e40?slim=true" 
          data-test-id="beehiiv-embed" 
          frameborder="0" 
          scrolling="no" 
          style="margin: 0; border-radius: 4px !important; background-color: transparent; width: 100%; height: 250px; border: 1px solid #eee;">
  </iframe>
</div>
`;

async function run() {
  console.log('Updating Newsletter page (ID 7)...');
  const status = await updatePage(7, beehiivContent);
  console.log(`Update status: ${status}`);
}

run();
