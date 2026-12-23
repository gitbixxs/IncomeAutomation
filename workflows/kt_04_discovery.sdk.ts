import { workflow, node, trigger, ifElse, expr, newCredential } from '@n8n/workflow-sdk';

// KT_04_Discovery: taeglich 07:30 Product-Hunt-Top-Posts ziehen, gegen kt_tools
// deduplizieren (Slug/Name/Domain), per LLM auf DACH-taugliche Business-Tools
// filtern und als status=seed in kt_tools einlegen. KT_01 uebernimmt den Rest.
// WICHTIG: Code-Node-helpers.httpRequest liefert nur den Body (keine Header/
// Redirects) -> PH-/r/-Links werden per echtem HTTP-Request-Node (HEAD,
// followRedirects=false, fullResponse) aufgeloest, nicht im Code-Node.

const daily = trigger({
  type: 'n8n-nodes-base.scheduleTrigger',
  version: 1.4,
  config: {
    name: 'Daily 07:30',
    parameters: {
      rule: { interval: [{ field: 'days', daysInterval: 1, triggerAtHour: 7, triggerAtMinute: 30 }] },
    },
  },
});

const manual = trigger({
  type: 'n8n-nodes-base.manualTrigger',
  version: 1,
  config: { name: 'Manual Run' },
});

const fetchPh = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Fetch Product Hunt',
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: `const PH = $env.PH_TOKEN || '';
const out = [];
const q = '{ posts(first: 30, order: NEWEST) { edges { node { name slug tagline website url votesCount featuredAt topics { edges { node { name } } } } } } }';
try {
  const r = await this.helpers.httpRequest({ method: 'POST', url: 'https://api.producthunt.com/v2/api/graphql', headers: { Authorization: 'Bearer ' + PH, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }), timeout: 60000 });
  const d = typeof r === 'string' ? JSON.parse(r) : r;
  if (!d.data || !d.data.posts) return [{ json: { debug_error: JSON.stringify(d).slice(0, 500), has_token: PH.length > 0 } }];
  for (const e of d.data.posts.edges || []) {
    const p = e.node;
    out.push({ json: { name: p.name || '', ph_slug: p.slug || '', tagline: p.tagline || '', ph_link: p.website || '', ph_url: p.url || '', votes: p.votesCount || 0, topics: (p.topics && p.topics.edges ? p.topics.edges.map((t) => t.node.name) : []).join(', '), src: 'producthunt' } });
  }
} catch (e) {
  return [{ json: { debug_error: String(e && e.message ? e.message : e).slice(0, 500), has_token: PH.length > 0, status: e.statusCode || (e.response && e.response.statusCode) || null } }];
}
const LISTS = ['https://raw.githubusercontent.com/mahseema/awesome-ai-tools/main/README.md', 'https://raw.githubusercontent.com/e2b-dev/awesome-ai-agents/main/README.md'];
const SKIP = /github\\.com|shields\\.io|badge|awesome\\.wtf|sindresorhus|youtube\\.com|youtu\\.be|wikipedia\\.org/i;
const STOP = /^(reviews?|announcement|github|source|paper|docs?|documentation|demo|here|link|website|blog|article|subscribe|video|more|read)$/i;
let gh = 0;
for (const lu of LISTS) {
  try {
    const r = await this.helpers.httpRequest({ method: 'GET', url: lu, timeout: 30000 });
    const md = typeof r === 'string' ? r : '';
    for (const ln of md.split('\\n')) {
      if (gh >= 80) break;
      const links = [...ln.matchAll(/\\[([^\\]]{2,60})\\]\\((https?:\\/\\/[^)\\s]+)\\)/g)];
      const m = links.find((x) => !STOP.test(x[1].trim()) && !SKIP.test(x[2]));
      if (!m) continue;
      const tagline = ln.slice(m.index + m[0].length).replace(/^\\s*[-:\\u2013\\u2014]\\s*/, '').replace(/\\[[^\\]]*\\]\\([^)]*\\)/g, '').trim();
      out.push({ json: { name: m[1].trim(), ph_slug: '', tagline: tagline.slice(0, 140), ph_link: m[2], ph_url: lu, votes: 0, topics: 'awesome-list', src: 'github' } });
      gh++;
    }
  } catch (e) {}
}
return out;`,
    },
  },
});

const loadExisting = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Load Existing Tools',
    parameters: {
      resource: 'row',
      operation: 'get',
      dataTableId: { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' },
      returnAll: true,
    },
  },
});

const dedupe = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Resolve & Dedupe',
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: `const errs = $input.all().filter((i) => i.json && i.json.debug_error);
if (errs.length) return errs.map((i) => ({ json: { _error: 'ph_fetch: ' + String(i.json.debug_error).slice(0, 300) } }));
const existing = $('Load Existing Tools').all().map((i) => i.json);
const haveSlugs = new Set(existing.map((r) => (r.slug || '').toLowerCase()));
const haveNames = new Set(existing.map((r) => (r.name || '').toLowerCase().replace(/[^a-z0-9]/g, '')));
const seen = new Set();
const out = [];
for (const it of $input.all()) {
  const p = it.json;
  const slug = (p.ph_slug || p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const nkey = (p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const hop = p.ph_link ? p.ph_link.split('?')[0] : '';
  if (!slug || !hop || seen.has(slug) || haveSlugs.has(slug) || haveNames.has(nkey)) continue;
  seen.add(slug);
  out.push({ json: { slug: slug, name: p.name, hop: hop, tagline: p.tagline, votes: p.votes, topics: p.topics, ph_url: p.ph_url } });
}
return out;`,
    },
  },
});

const resolveUrl = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.5,
  config: {
    name: 'Resolve URL',
    parameters: {
      method: 'HEAD',
      url: expr('{{ $json.hop }}'),
      options: {
        redirect: { redirect: { followRedirects: false } },
        response: { response: { fullResponse: true, neverError: true, responseFormat: 'text' } },
        timeout: 15000,
      },
    },
    onError: 'continueErrorOutput',
  },
});

const applyUrl = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Apply URL',
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: `const src = $('Resolve & Dedupe').all();
const existing = $('Load Existing Tools').all().map((i) => i.json);
const haveDomains = new Set(existing.map((r) => { const m = String(r.website_url || '').match(/^https?:\\/\\/(?:www\\.)?([^\\/]+)/); return m ? m[1] : ''; }));
const strip = (u) => String(u).split('#')[0].split('?')[0].replace(/\\/+$/, '');
const BLOCK = ['bit.ly', 't.co', 'goo.gl', 'linktr.ee', 'tinyurl.com', 'gum.co', 'buff.ly', 'cutt.ly', 'rb.gy', 'ow.ly', 'rebrand.ly', 'soo.gd'];
const out = [];
const seenDomains = new Set();
$input.all().forEach((it, i) => {
  const pair = Array.isArray(it.pairedItem) ? it.pairedItem[0] : it.pairedItem;
  const idx = pair && typeof pair.item === 'number' ? pair.item : i;
  const p = src[idx] && src[idx].json;
  if (!p) return;
  const loc = it.json && it.json.headers && it.json.headers.location;
  let url = null;
  if (loc && String(loc).indexOf('producthunt.com') < 0) url = strip(String(loc));
  else if (!loc && p.hop && p.hop.indexOf('producthunt.com') < 0) url = strip(p.hop);
  if (!url || url.indexOf('producthunt.com') >= 0) return;
  const m = url.match(/^https?:\\/\\/(?:www\\.)?([^\\/]+)/);
  let domain = m ? m[1] : '';
  const AFF = ['affiliate', 'get', 'try', 'go', 'refer', 'links', 'track', 'click'];
  const parts = domain.split('.');
  if (parts.length > 2 && AFF.indexOf(parts[0]) >= 0) { domain = parts.slice(1).join('.'); url = 'https://' + domain; }
  if (!domain || BLOCK.indexOf(domain) >= 0 || haveDomains.has(domain) || seenDomains.has(domain)) return;
  if (String(p.ph_url || '').indexOf('githubusercontent') >= 0) {
    const key = String(p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const dom = domain.replace(/[^a-z0-9]/g, '');
    const dparts = domain.split('.');
    const sld = (dparts[dparts.length - 2] || '').replace(/[^a-z0-9]/g, '');
    if (key.length >= 3 && dom.indexOf(key) < 0 && (sld.length < 3 || key.indexOf(sld) < 0)) return;
  }
  seenDomains.add(domain);
  out.push({ json: { slug: p.slug, name: p.name, website_url: url, domain: domain, tagline: p.tagline, votes: p.votes, topics: p.topics, ph_url: p.ph_url } });
});
return out;`,
    },
  },
});

const llmFilter = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'LLM Filter',
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: `const HF = $env.HF_TOKEN || '';
const items = $input.all().map((i) => i.json);
if (!items.length) return [];
const CATS = ['Chatbots & Assistenten', 'Text & Schreiben', 'Uebersetzung', 'Bild & Design', 'Video & Audio', 'Produktivitaet', 'Marketing & SEO', 'Coding & Entwicklung', 'Daten & Analyse', 'Kundenservice & Support', 'Vertrieb & Sales', 'HR & Recruiting', 'Finanzen & Buchhaltung', 'Sonstiges'];
const SYS = 'Du kuratierst KI- und SaaS-Tools fuer ki-toolcheck.de (DACH-Raum, Business-Nutzer). Antworte NUR mit einem JSON-Array ohne Markdown: [{"i":number,"keep":boolean,"category":string,"reason":string}]. Kriterien fuer keep=true: echtes professionelles Software-Tool (SaaS/App) mit KI-Bezug, geeignet fuer Unternehmen oder Freelancer im DACH-Raum, mit echter Produkt-Website. keep=false fuer: Spiele, reine Dev-Tools ohne Business-Nutzen, Infoprodukte, Newsletter, Listen/Verzeichnisse, KI-Basismodelle ohne fertiges Endprodukt, Crypto/NFT, Dubioses, Tools ohne KI-Bezug. category muss einer dieser Werte sein: ' + CATS.join('|') + '. i = Index aus der Eingabeliste. reason kurz deutsch.';
const verdicts = [];
let fails = 0;
let lastErr = '';
const CHUNK = 40;
for (let off = 0; off < items.length; off += CHUNK) {
  const slice = items.slice(off, off + CHUNK);
  const list = slice.map((p, i) => ({ i: off + i, name: String(p.name).slice(0, 80), tagline: String(p.tagline).slice(0, 140), topics: String(p.topics).slice(0, 120), votes: p.votes }));
  try {
    const r = await this.helpers.httpRequest({ method: 'POST', url: 'https://router.huggingface.co/v1/chat/completions', headers: { Authorization: 'Bearer ' + HF, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'Qwen/Qwen2.5-72B-Instruct', temperature: 0.1, max_tokens: 4000, messages: [{ role: 'system', content: SYS }, { role: 'user', content: JSON.stringify(list) }] }), timeout: 90000 });
    const txt = (typeof r === 'string' ? JSON.parse(r) : r).choices[0].message.content;
    const v = JSON.parse(txt.slice(txt.indexOf('['), txt.lastIndexOf(']') + 1));
    if (Array.isArray(v)) verdicts.push.apply(verdicts, v);
  } catch (e) { fails++; lastErr = String(e && e.message ? e.message : e).slice(0, 300); }
}
if (fails > 0 && verdicts.length === 0) return [{ json: { _error: 'llm: ' + lastErr } }];
const out = [];
for (const v of verdicts) {
  if (v && v.keep === true && typeof v.i === 'number' && items[v.i]) {
    const p = items[v.i];
    const cat = CATS.indexOf(v.category) >= 0 ? v.category : 'Sonstiges';
    out.push({ json: { slug: p.slug, name: p.name, website_url: p.website_url, category: cat, tagline: p.tagline, votes: p.votes, ph_url: p.ph_url, reason: v.reason || '' } });
  }
}
const final = out.slice(0, 15);
if (fails > 0) final.push({ json: { _error: 'llm: ' + fails + ' Chunk(s) fehlgeschlagen (' + lastErr + ')' } });
return final;`,
    },
  },
});

const insertSeed = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Insert Seed',
    parameters: {
      resource: 'row',
      operation: 'insert',
      dataTableId: { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          slug: expr('{{ $json.slug }}'),
          name: expr('{{ $json.name }}'),
          website_url: expr('{{ $json.website_url }}'),
          category: expr('{{ $json.category }}'),
          status: 'seed',
          dsgvo_status: 'unknown',
        },
        schema: [
          { id: 'slug', displayName: 'slug', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'name', displayName: 'name', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'website_url', displayName: 'website_url', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'category', displayName: 'category', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'dsgvo_status', displayName: 'dsgvo_status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
        ],
      },
    },
  },
});

const errIf = (name: string) =>
  ifElse({
    version: 2.4,
    config: {
      name,
      parameters: {
        conditions: {
          combinator: 'and',
          options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
          conditions: [{ leftValue: expr('{{ $json._error }}'), rightValue: '', operator: { type: 'string', operation: 'notEmpty' } }],
        },
      },
    },
  });

const errAfterDedupe = errIf('Fehler?');
const errAfterLlm = errIf('Fehler? 2');

const notifyError = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Notify Error',
    parameters: {
      resource: 'message',
      operation: 'sendMessage',
      chatId: '376793850',
      text: expr("{{ 'KT_04 FEHLER:\\n' + $input.all().map((i) => '· ' + String(i.json._error || 'unbekannt').replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('\\n') }}"),
      additionalFields: { appendAttribution: false, disable_web_page_preview: true, parse_mode: 'HTML' },
    },
    credentials: { telegramApi: newCredential('Telegram KI-Toolcheck', 'WuX91vmTZgePE2LM') },
    onError: 'continueRegularOutput',
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 5000,
  },
});

const notify = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Notify Telegram',
    parameters: {
      resource: 'message',
      operation: 'sendMessage',
      chatId: '376793850',
      text: expr("{{ 'KT_04 Discovery: ' + $input.all().length + ' neue Kandidaten eingelegt (status=seed):\\n' + $input.all().map((i) => '· ' + String(i.json.name).replace(/&/g, '&amp;').replace(/</g, '&lt;') + ' (' + String(i.json.category).replace(/&/g, '&amp;') + ')').join('\\n') }}"),
      additionalFields: { appendAttribution: false, disable_web_page_preview: true, parse_mode: 'HTML' },
    },
    credentials: { telegramApi: newCredential('Telegram KI-Toolcheck', 'WuX91vmTZgePE2LM') },
    onError: 'continueRegularOutput',
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 5000,
  },
});

export default workflow('kt-04-discovery', 'KT_04_Discovery')
  .add(daily)
  .to(loadExisting)
  .add(manual)
  .to(loadExisting)
  .add(loadExisting)
  .to(fetchPh)
  .to(dedupe)
  .to(errAfterDedupe.onTrue(notifyError))
  .to(resolveUrl)
  .to(applyUrl)
  .to(llmFilter)
  .to(errAfterLlm.onTrue(notifyError))
  .to(insertSeed)
  .to(notify);
