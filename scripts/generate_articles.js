/**
 * generate_articles.js
 * 
 * Generates and publishes SEO-optimized KI-tool review articles
 * directly to ki-toolcheck.de via WordPress REST API + HuggingFace LLM.
 * 
 * Usage: node scripts/generate_articles.js [count]
 * Default: generates 3 articles
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = process.env.WP_AUTH;
const HF_TOKEN = process.env.HF_TOKEN;

const CATEGORY_MAP = {
  'AI Writing': 2, 'AI Video': 3, 'AI SEO': 4, 'AI Voice': 5,
  'AI Design': 6, 'AI Automatisierung': 7, 'AI Produktivität': 8,
  'Tool-Vergleiche': 9, 'AI Werbung': 6, 'AI Newsletter': 8,
  'AI Bildgenerierung': 6, 'VPN/Sicherheit': 1
};

function httpsRequest(method, url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = {
      hostname: u.hostname, path: u.pathname + u.search,
      method, headers: { ...headers, 'Content-Type': 'application/json' }
    };
    const bodyStr = body ? JSON.stringify(body) : null;
    if (bodyStr) opts.headers['Content-Length'] = Buffer.byteLength(bodyStr);

    const req = https.request(opts, res => {
      let chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        try { resolve(JSON.parse(raw)); }
        catch(e) { reject(new Error(`Parse error (${res.statusCode}): ${raw.substring(0, 300)}`)); }
      });
    });
    req.setTimeout(180000);
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function generateArticle(keyword, tool) {
  console.log(`\n🤖 Generating article for: "${keyword.keyword}" (${tool.name})...`);
  
  const systemPrompt = `Du bist ein erfahrener deutschsprachiger SEO-Texter und KI-Tool-Experte. Erstelle einen umfassenden, SEO-optimierten Review-Artikel.

ARTIKEL-STRUKTUR:
1. Einleitender Absatz (150-200 Wörter) - packend, Keyword im ersten Satz
2. H2: Was ist ${tool.name}? - Kurzbeschreibung
3. H2: ${tool.name} Preise 2026 - Preistabelle als HTML <figure class="wp-block-table"><table>...</table></figure>
4. H2: ${tool.name} Features im Test - 3-4 Unterabschnitte mit konkreten Erfahrungen
5. H2: Vorteile und Nachteile - Pro/Contra als Listen
6. H2: ${tool.name} vs Alternativen - Vergleichstabelle
7. H2: Für wen lohnt sich ${tool.name}?
8. H2: Unser Fazit: ${tool.rating}/10 Punkte
9. H2: Häufig gestellte Fragen (FAQ) - 3-4 Fragen

SEO-REGELN:
- Hauptkeyword "${keyword.keyword}" mindestens 5x natürlich einbauen
- Artikel muss mindestens 1.500 Wörter lang sein
- Am Ende: '→ Alle KI-Tool-Reviews auf ki-toolcheck.de'

FORMAT: Reines WordPress Block-HTML mit <!-- wp:heading -->, <!-- wp:paragraph -->, <!-- wp:list -->, <!-- wp:table --> Blöcken.

ANTWORT: JSON-Objekt mit: title, slug, excerpt (max 155 Zeichen), content (WordPress Block-HTML)`;

  const userPrompt = `Erstelle einen SEO-Artikel:
KEYWORD: ${keyword.keyword}
ARTIKEL-TYP: ${keyword.articleType}
TOOL: ${tool.name}
WEBSITE: ${tool.website}
KATEGORIE: ${tool.category}
PREIS: ${tool.price}
FEATURES: ${tool.keyFeatures}
VORTEILE: ${tool.pros}
NACHTEILE: ${tool.cons}
BEWERTUNG: ${tool.rating}/10
ZIELGRUPPE: ${tool.targetAudience}
ALTERNATIVEN: ${(tool.alternatives || []).join(', ')}
JAHR: 2026`;

  const llmResponse = await httpsRequest('POST', 'https://router.huggingface.co/v1/chat/completions', 
    { 'Authorization': `Bearer ${HF_TOKEN}` },
    {
      model: 'Qwen/Qwen2.5-72B-Instruct',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 4000,
      temperature: 0.6
    }
  );

  const content = llmResponse.choices[0].message.content;
  
  // Parse JSON from response
  let jsonStr = content;
  const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) jsonStr = jsonMatch[1].trim();
  else {
    const rawMatch = content.match(/\{[\s\S]*\}/);
    if (rawMatch) jsonStr = rawMatch[0];
  }

  return JSON.parse(jsonStr);
}

async function publishToWordPress(article, catId) {
  console.log(`  📤 Publishing: "${article.title}"...`);
  
  const result = await httpsRequest('POST', `${WP_URL}/posts`,
    { 'Authorization': WP_AUTH },
    {
      title: article.title,
      slug: article.slug,
      content: article.content,
      excerpt: article.excerpt,
      status: 'publish',
      categories: [catId],
      tags: [20, 23] // KI-Review, Deutsch
    }
  );

  return result;
}

async function main() {
  const count = parseInt(process.argv[2]) || 3;
  const toolsData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'affiliate-programs.json'), 'utf8'));
  const keywordsData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'keywords.json'), 'utf8'));

  // Get already published slugs to avoid duplicates
  const existingPosts = await httpsRequest('GET', `${WP_URL}/posts?per_page=100`, { 'Authorization': WP_AUTH });
  const existingSlugs = new Set((existingPosts || []).map(p => p.slug));
  console.log(`📊 ${existingSlugs.size} existing articles found`);

  // Sort keywords by priority (highest first), filter out already done
  const pendingKeywords = keywordsData.keywords
    .filter(k => !existingSlugs.has(k.keyword.replace(/\s+/g, '-').toLowerCase()))
    .sort((a, b) => b.priority - a.priority);

  console.log(`📋 ${pendingKeywords.length} keywords remaining, generating ${count} articles...\n`);

  let published = 0;
  for (let i = 0; i < Math.min(count, pendingKeywords.length); i++) {
    const kw = pendingKeywords[i];
    const tool = toolsData.tools.find(t => t.name === kw.toolName) || toolsData.tools[0];
    const catId = CATEGORY_MAP[tool.category] || 1;

    try {
      const article = await generateArticle(kw, tool);
      const result = await publishToWordPress(article, catId);
      console.log(`  ✅ Published: ${result.link}`);
      published++;
      
      // Wait 3 seconds between articles to avoid rate limiting
      if (i < count - 1) {
        console.log('  ⏳ Waiting 3s...');
        await new Promise(r => setTimeout(r, 3000));
      }
    } catch (e) {
      console.log(`  ❌ Error for "${kw.keyword}": ${e.message.substring(0, 200)}`);
    }
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(`🎉 Done! ${published}/${count} articles published.`);
  console.log(`🔗 See results: https://ki-toolcheck.de`);
}

main().catch(e => console.error('Fatal:', e));
