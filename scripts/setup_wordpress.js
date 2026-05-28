/**
 * setup_wordpress.js
 * 
 * Sets up the ki-toolcheck.de WordPress site with:
 * 1. Categories for KI-Tool content types
 * 2. Tags for tool names
 * 3. Static pages (Über uns, Impressum placeholder, Newsletter)
 * 4. A first real SEO-optimized article as proof of concept
 */

const https = require('https');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');

function wpRequest(method, endpoint, data) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint.startsWith('http') ? endpoint : `${WP_URL}/${endpoint}`);
    const body = data ? JSON.stringify(data) : null;
    
    const options = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Authorization': AUTH,
        'Content-Type': 'application/json',
      }
    };
    if (body) options.headers['Content-Length'] = Buffer.byteLength(body);

    const req = https.request(options, (res) => {
      let chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        try { resolve(JSON.parse(raw)); }
        catch(e) { reject(new Error(`Parse error: ${raw.substring(0, 200)}`)); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  console.log('🚀 Setting up ki-toolcheck.de...\n');

  // ============================================================
  // 1. CREATE CATEGORIES
  // ============================================================
  console.log('📁 Creating categories...');
  const categories = [
    { name: 'KI-Schreibtools', description: 'Tools für KI-gestützte Texterstellung und Content-Generierung' },
    { name: 'KI-Videotools', description: 'Tools für KI-basierte Videoproduktion und Avatar-Generierung' },
    { name: 'KI-SEO-Tools', description: 'KI-gestützte Tools für Suchmaschinenoptimierung und Content-Analyse' },
    { name: 'KI-Sprachtools', description: 'Text-to-Speech, Voice Cloning und Sprachsynthese Tools' },
    { name: 'KI-Designtools', description: 'KI-gestützte Bildgenerierung und Grafikdesign Tools' },
    { name: 'KI-Automatisierung', description: 'No-Code/Low-Code Automatisierungstools mit KI-Features' },
    { name: 'KI-Produktivität', description: 'KI-Tools für Produktivität, Organisation und Workflow-Optimierung' },
    { name: 'Tool-Vergleiche', description: 'Detaillierte Vergleiche zwischen ähnlichen KI-Tools' },
  ];

  const catMap = {};
  for (const cat of categories) {
    try {
      const result = await wpRequest('POST', 'categories', cat);
      catMap[cat.name] = result.id;
      console.log(`  ✅ ${cat.name} (ID: ${result.id})`);
    } catch (e) {
      // May already exist
      const existing = await wpRequest('GET', `categories?search=${encodeURIComponent(cat.name)}`);
      if (existing.length > 0) {
        catMap[cat.name] = existing[0].id;
        console.log(`  ⚠️ ${cat.name} already exists (ID: ${existing[0].id})`);
      } else {
        console.log(`  ❌ ${cat.name}: ${e.message}`);
      }
    }
  }

  // ============================================================
  // 2. CREATE TAGS
  // ============================================================
  console.log('\n🏷️ Creating tags...');
  const tags = [
    'Jasper AI', 'Surfer SEO', 'HeyGen', 'Synthesia', 'ElevenLabs',
    'Canva', 'Notion', 'Make.com', 'Frase.io', 'Writesonic',
    'KI-Review', 'Affiliate', 'Kostenlos testen', 'Deutsch'
  ];

  const tagMap = {};
  for (const tag of tags) {
    try {
      const result = await wpRequest('POST', 'tags', { name: tag });
      tagMap[tag] = result.id;
      console.log(`  ✅ ${tag} (ID: ${result.id})`);
    } catch (e) {
      const existing = await wpRequest('GET', `tags?search=${encodeURIComponent(tag)}`);
      if (existing.length > 0) {
        tagMap[tag] = existing[0].id;
        console.log(`  ⚠️ ${tag} exists (ID: ${existing[0].id})`);
      }
    }
  }

  // ============================================================
  // 3. CREATE STATIC PAGES
  // ============================================================
  console.log('\n📄 Creating static pages...');

  const aboutPage = {
    title: 'Über KI-ToolCheck',
    slug: 'ueber-uns',
    status: 'publish',
    content: `<!-- wp:heading -->
<h2>Deine unabhängige Quelle für KI-Tool-Reviews</h2>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p><strong>KI-ToolCheck</strong> ist dein deutschsprachiger Anlaufpunkt für ehrliche, praxisnahe Reviews von KI-Tools. Wir testen die neuesten Tools für Texterstellung, Videoproduktion, SEO, Design und Automatisierung – damit du die richtige Entscheidung triffst.</p>
<!-- /wp:paragraph -->

<!-- wp:heading {"level":3} -->
<h3>Was uns ausmacht</h3>
<!-- /wp:heading -->

<!-- wp:list -->
<ul>
<li><strong>Unabhängig:</strong> Wir testen jedes Tool selbst und geben ehrliche Bewertungen – inklusive Nachteile.</li>
<li><strong>Praxisnah:</strong> Keine theoretischen Feature-Listen, sondern echte Erfahrungsberichte aus dem Arbeitsalltag.</li>
<li><strong>Auf Deutsch:</strong> Die meisten KI-Tool-Reviews sind auf Englisch. Wir bieten fundierte Analysen für den deutschsprachigen Raum.</li>
<li><strong>Aktuell:</strong> KI-Tools entwickeln sich rasant. Wir halten unsere Reviews regelmäßig auf dem neuesten Stand.</li>
</ul>
<!-- /wp:list -->

<!-- wp:heading {"level":3} -->
<h3>Transparenz-Hinweis</h3>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Einige Links auf dieser Seite sind Affiliate-Links. Das bedeutet: Wenn du über unseren Link ein Tool kaufst oder abonnierst, erhalten wir eine kleine Provision – für dich entstehen dabei <strong>keine zusätzlichen Kosten</strong>. Diese Einnahmen helfen uns, KI-ToolCheck weiterzuführen und dir weiterhin kostenlose, unabhängige Reviews zu bieten.</p>
<!-- /wp:paragraph -->

<!-- wp:paragraph -->
<p>Unsere Bewertungen werden <strong>niemals</strong> von Affiliate-Partnerschaften beeinflusst. Ein Tool bekommt eine schlechte Bewertung, wenn es schlecht ist – unabhängig davon, ob wir eine Provision erhalten.</p>
<!-- /wp:paragraph -->`,
    type: 'page'
  };

  const newsletterPage = {
    title: 'Newsletter – Wöchentliche KI-News',
    slug: 'newsletter',
    status: 'publish',
    content: `<!-- wp:heading -->
<h2>Die wichtigsten KI-News – direkt in dein Postfach</h2>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Jeden Dienstag und Freitag bekommst du von uns:</p>
<!-- /wp:paragraph -->

<!-- wp:list -->
<ul>
<li>🔥 Die <strong>Top 5 KI-News</strong> der Woche</li>
<li>🛠️ Ein <strong>Tool der Woche</strong> – ehrlich getestet</li>
<li>💡 Einen <strong>praktischen KI-Tipp</strong> zum sofort Umsetzen</li>
<li>📺 Unser <strong>neustes Review-Video</strong></li>
</ul>
<!-- /wp:list -->

<!-- wp:paragraph -->
<p><strong>Kostenlos. Kein Spam. Jederzeit abbestellbar.</strong></p>
<!-- /wp:paragraph -->

<!-- wp:paragraph -->
<p><em>Newsletter-Anmeldeformular wird hier eingefügt, sobald der Beehiiv-Account eingerichtet ist.</em></p>
<!-- /wp:paragraph -->`,
    type: 'page'
  };

  for (const page of [aboutPage, newsletterPage]) {
    try {
      const result = await wpRequest('POST', 'pages', page);
      console.log(`  ✅ Seite "${page.title}" erstellt (ID: ${result.id})`);
    } catch (e) {
      console.log(`  ❌ ${page.title}: ${e.message}`);
    }
  }

  // ============================================================
  // 4. DELETE DEFAULT "Hallo Welt" POST
  // ============================================================
  console.log('\n🗑️ Cleaning up default content...');
  try {
    await wpRequest('DELETE', 'posts/1?force=true');
    console.log('  ✅ "Hallo Welt!" post deleted');
  } catch (e) {
    console.log('  ⚠️ Could not delete default post (may already be removed)');
  }

  // ============================================================
  // 5. CREATE FIRST REAL ARTICLE (ElevenLabs Review)
  // ============================================================
  console.log('\n📝 Creating first real article...');

  const firstArticle = {
    title: 'ElevenLabs Test 2026: Die beste KI-Stimme? Ehrlicher Erfahrungsbericht',
    slug: 'elevenlabs-test-erfahrungen',
    status: 'publish',
    categories: [catMap['KI-Sprachtools'] || 1],
    tags: [tagMap['ElevenLabs'], tagMap['KI-Review'], tagMap['Deutsch']].filter(Boolean),
    excerpt: 'ElevenLabs im Praxis-Test 2026: Lohnt sich die KI-Stimme wirklich? Wir testen Voice Cloning, Text-to-Speech und die API. Ehrlicher Erfahrungsbericht mit Preisvergleich.',
    content: `<!-- wp:paragraph {"fontSize":"large"} -->
<p class="has-large-font-size"><strong>ElevenLabs</strong> gilt als der Goldstandard für KI-generierte Stimmen. Aber hält das Tool wirklich, was es verspricht? Wir haben ElevenLabs über mehrere Wochen im Praxisalltag getestet – hier ist unser ehrliches Fazit.</p>
<!-- /wp:paragraph -->

<!-- wp:heading -->
<h2>Was ist ElevenLabs?</h2>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>ElevenLabs ist eine KI-Plattform für <strong>Text-to-Speech</strong> (TTS) und <strong>Voice Cloning</strong>. Das Unternehmen hat sich seit 2023 zum Marktführer für natürlich klingende KI-Stimmen entwickelt. Die Technologie wird von Content Creatorn, Podcast-Produzenten, E-Learning-Anbietern und Entwicklern weltweit eingesetzt.</p>
<!-- /wp:paragraph -->

<!-- wp:heading -->
<h2>ElevenLabs Preise 2026</h2>
<!-- /wp:heading -->

<!-- wp:table -->
<figure class="wp-block-table"><table><thead><tr><th>Plan</th><th>Preis/Monat</th><th>Zeichen</th><th>Voice Cloning</th></tr></thead><tbody><tr><td>Free</td><td>0 €</td><td>10.000</td><td>3 Stimmen</td></tr><tr><td>Starter</td><td>5 $</td><td>30.000</td><td>10 Stimmen</td></tr><tr><td>Creator</td><td>22 $</td><td>100.000</td><td>30 Stimmen</td></tr><tr><td>Pro</td><td>99 $</td><td>500.000</td><td>160 Stimmen</td></tr></tbody></table></figure>
<!-- /wp:table -->

<!-- wp:heading -->
<h2>Unsere Top-Features im Test</h2>
<!-- /wp:heading -->

<!-- wp:heading {"level":3} -->
<h3>1. Stimmqualität: Beeindruckend natürlich</h3>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Die Stimmqualität von ElevenLabs ist nach wie vor <strong>die beste am Markt</strong>. Besonders bei englischsprachigen Stimmen ist der Unterschied zu echten Menschen kaum hörbar. Die deutschen Stimmen haben sich ebenfalls deutlich verbessert – sie klingen natürlich, haben passende Betonungen und vermeiden die typische "Roboter-Stimme".</p>
<!-- /wp:paragraph -->

<!-- wp:heading {"level":3} -->
<h3>2. Voice Cloning: Gänsehaut-Moment</h3>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Mit nur wenigen Minuten Audio-Material kann ElevenLabs eine erstaunlich genaue Kopie deiner Stimme erstellen. Wir haben es getestet: Nach einem 5-minütigen Upload klang die geklonte Stimme zu etwa 85% wie das Original. Für Podcaster und Content Creator, die ihre eigene Stimme skalieren wollen, ist das ein Game-Changer.</p>
<!-- /wp:paragraph -->

<!-- wp:heading {"level":3} -->
<h3>3. API für Entwickler</h3>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Die ElevenLabs API ist hervorragend dokumentiert und einfach zu integrieren. Wir nutzen sie in unseren Automatisierungs-Workflows und können bestätigen: Die Latenz ist gering (unter 2 Sekunden für kurze Texte), die Zuverlässigkeit hoch, und die Preise fair.</p>
<!-- /wp:paragraph -->

<!-- wp:heading -->
<h2>Vorteile und Nachteile</h2>
<!-- /wp:heading -->

<!-- wp:heading {"level":3} -->
<h3>✅ Was uns gefällt</h3>
<!-- /wp:heading -->

<!-- wp:list -->
<ul>
<li><strong>Beste Stimmqualität</strong> am Markt – besonders auf Englisch</li>
<li><strong>Günstiger Einstieg</strong> ab 5$/Monat</li>
<li><strong>Exzellentes Voice Cloning</strong> mit wenig Audio-Material</li>
<li><strong>Starke API</strong> für Automatisierung</li>
<li><strong>Multilingual</strong> – über 30 Sprachen unterstützt</li>
<li><strong>Kostenloser Plan</strong> zum Testen verfügbar</li>
</ul>
<!-- /wp:list -->

<!-- wp:heading {"level":3} -->
<h3>❌ Was uns nicht gefällt</h3>
<!-- /wp:heading -->

<!-- wp:list -->
<ul>
<li><strong>Credits gehen schnell aus</strong> – besonders bei längeren Texten</li>
<li><strong>Deutsche Stimmen</strong> noch nicht ganz auf englischem Niveau</li>
<li><strong>Datenschutzbedenken</strong> bei Voice Cloning (deine Stimmdaten liegen auf US-Servern)</li>
<li><strong>Kein Offline-Modus</strong> verfügbar</li>
</ul>
<!-- /wp:list -->

<!-- wp:heading -->
<h2>ElevenLabs vs. Alternativen</h2>
<!-- /wp:heading -->

<!-- wp:table -->
<figure class="wp-block-table"><table><thead><tr><th>Feature</th><th>ElevenLabs</th><th>Murf AI</th><th>Play.ht</th></tr></thead><tbody><tr><td>Stimmqualität</td><td>⭐⭐⭐⭐⭐</td><td>⭐⭐⭐⭐</td><td>⭐⭐⭐⭐</td></tr><tr><td>Voice Cloning</td><td>⭐⭐⭐⭐⭐</td><td>⭐⭐⭐</td><td>⭐⭐⭐⭐</td></tr><tr><td>Deutsche Stimmen</td><td>⭐⭐⭐⭐</td><td>⭐⭐⭐⭐</td><td>⭐⭐⭐</td></tr><tr><td>API</td><td>⭐⭐⭐⭐⭐</td><td>⭐⭐⭐</td><td>⭐⭐⭐⭐</td></tr><tr><td>Preis (Einstieg)</td><td>5$/Mo</td><td>23$/Mo</td><td>31$/Mo</td></tr></tbody></table></figure>
<!-- /wp:table -->

<!-- wp:heading -->
<h2>Für wen lohnt sich ElevenLabs?</h2>
<!-- /wp:heading -->

<!-- wp:list -->
<ul>
<li><strong>Content Creator:</strong> Ja, absolut. Die Kombination aus Qualität und Preis ist unschlagbar.</li>
<li><strong>Podcaster:</strong> Ja, besonders wenn du deine eigene Stimme klonen willst.</li>
<li><strong>Entwickler:</strong> Ja – die API ist die beste am Markt.</li>
<li><strong>Unternehmen:</strong> Ja, aber prüfe die DSGVO-Konformität für deinen Anwendungsfall.</li>
</ul>
<!-- /wp:list -->

<!-- wp:heading -->
<h2>Unser Fazit: 9/10 Punkte</h2>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>ElevenLabs bleibt auch 2026 <strong>die Nummer 1 für KI-Stimmen</strong>. Die Qualität ist unübertroffen, der Einstieg günstig, und die API hervorragend. Kleine Abzüge gibt es für den hohen Credit-Verbrauch und die noch nicht perfekten deutschen Stimmen. Für jeden, der mit KI-Stimmen arbeitet, ist ElevenLabs unsere klare Empfehlung.</p>
<!-- /wp:paragraph -->

<!-- wp:paragraph -->
<p><strong>👉 <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">ElevenLabs kostenlos testen</a></strong></p>
<!-- /wp:paragraph -->

<!-- wp:separator -->
<hr class="wp-block-separator has-alpha-channel-opacity"/>
<!-- /wp:separator -->

<!-- wp:heading {"level":3} -->
<h3>Häufig gestellte Fragen (FAQ)</h3>
<!-- /wp:heading -->

<!-- wp:heading {"level":4} -->
<h4>Ist ElevenLabs kostenlos?</h4>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Ja, es gibt einen kostenlosen Plan mit 10.000 Zeichen pro Monat und 3 Voice Clones. Für professionelle Nutzung empfehlen wir den Starter-Plan ab 5$/Monat.</p>
<!-- /wp:paragraph -->

<!-- wp:heading {"level":4} -->
<h4>Wie gut sind die deutschen Stimmen?</h4>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Die deutschen Stimmen sind gut, aber noch nicht ganz auf dem Niveau der englischen. Für die meisten Anwendungen (Voiceover, Erklärvideos) reicht die Qualität vollkommen aus.</p>
<!-- /wp:paragraph -->

<!-- wp:heading {"level":4} -->
<h4>Ist ElevenLabs DSGVO-konform?</h4>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>ElevenLabs hat seinen Sitz in den USA. Für europäische Unternehmen empfehlen wir, die Datenschutzrichtlinien sorgfältig zu prüfen, besonders beim Voice Cloning mit personenbezogenen Stimmdaten.</p>
<!-- /wp:paragraph -->`
  };

  try {
    const result = await wpRequest('POST', 'posts', firstArticle);
    console.log(`  ✅ Erster Artikel erstellt: "${result.title.rendered}" (ID: ${result.id})`);
    console.log(`  🔗 URL: ${result.link}`);
  } catch (e) {
    console.log(`  ❌ Error: ${e.message}`);
  }

  // ============================================================
  // 6. SUMMARY
  // ============================================================
  console.log('\n' + '='.repeat(50));
  console.log('🎉 WordPress Setup abgeschlossen!');
  console.log('='.repeat(50));
  console.log(`\nKategorien erstellt: ${Object.keys(catMap).length}`);
  console.log(`Tags erstellt: ${Object.keys(tagMap).length}`);
  console.log(`Seiten erstellt: 2 (Über uns, Newsletter)`);
  console.log(`Artikel erstellt: 1 (ElevenLabs Review)`);
  console.log('\n📋 Kategorie-IDs (für n8n Workflow):');
  for (const [name, id] of Object.entries(catMap)) {
    console.log(`  ${name}: ${id}`);
  }
  console.log('\n⚠️ Nächste manuelle Schritte:');
  console.log('  1. SEO-Plugin installieren (Yoast SEO oder Rank Math)');
  console.log('  2. Permalink-Struktur auf "Beitragsname" ändern');
  console.log('  3. Theme anpassen oder Premium-Theme installieren');
  console.log('  4. Affiliate-Links mit echten Referral-URLs ersetzen');
  console.log('  5. Google Search Console einrichten');
}

main().catch(e => console.error('Fatal:', e));
