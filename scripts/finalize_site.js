const https = require('https');
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');
const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';

async function api(method, endpoint, body = null) {
  return new Promise((resolve) => {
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
    req.on('error', (e) => resolve({ status: 500, error: e }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  // 1. Update Pages
  console.log('Updating About Page (6)...');
  await api('POST', 'pages/6', { 
    content: '<h2>Willkommen bei KI-ToolCheck</h2><p>KI-ToolCheck ist deine unabhängige Anlaufstelle für ehrliche KI-Tests. Wir testen jedes Tool selbst und geben ehrliche Bewertungen – inklusive Nachteile.</p><h3>Warum uns vertrauen?</h3><ul><li><strong>Unabhängig:</strong> Wir sind an keinen Hersteller gebunden.</li><li><strong>Praxisnah:</strong> Wir zeigen reale Workflows.</li><li><strong>Aktuell:</strong> Wir halten unsere Reviews regelmäßig auf dem neuesten Stand.</li></ul>' 
  });

  console.log('Updating Newsletter Page (7)...');
  await api('POST', 'pages/7', { 
    content: '<h2>KI-ToolCheck Newsletter</h2><p>Melde dich an und erhalte wöchentlich die spannendsten News aus der KI-Welt direkt in dein Postfach.</p><p>Verpasse keine neuen Tools und profitiere von unseren exklusiven Tipps zur Automatisierung.</p>' 
  });

  // 2. Clear Menu 46 (Primary)
  console.log('Clearing Menu 46...');
  const itemsRes = await api('GET', 'menu-items?menus=46');
  if (itemsRes.status === 200) {
    const items = JSON.parse(itemsRes.data);
    for (const item of items) {
      await api('DELETE', `menu-items/${item.id}?force=true`);
    }
  }

  // 3. Add correct Menu Items to 46
  console.log('Adding new Menu Items...');
  await api('POST', 'menu-items', { menu_order: 1, title: 'Startseite', url: 'https://ki-toolcheck.de/', status: 'publish', menus: 46 });
  await api('POST', 'menu-items', { menu_order: 2, title: 'Über uns', object_id: 6, object: 'page', type: 'post_type', status: 'publish', menus: 46 });
  await api('POST', 'menu-items', { menu_order: 3, title: 'Newsletter', object_id: 7, object: 'page', type: 'post_type', status: 'publish', menus: 46 });

  // 4. Ensure settings
  console.log('Finalizing settings...');
  await api('POST', 'settings', { show_on_front: 'posts' });

  console.log('✅ Site finalized!');
}

run();
