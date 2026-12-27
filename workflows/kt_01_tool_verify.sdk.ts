import { workflow, node, trigger, ifElse, expr, newCredential } from '@n8n/workflow-sdk';

const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Manual Run' } });

const daily = trigger({
  type: 'n8n-nodes-base.scheduleTrigger',
  version: 1.4,
  config: { name: 'Daily 09:00 Verify', parameters: { rule: { interval: [{ field: 'days', daysInterval: 1, triggerAtHour: 9, triggerAtMinute: 0 }] } } }
});

const loadSeeds = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Load Seed Tools',
    parameters: {
      resource: 'row',
      operation: 'get',
      dataTableId: { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' },
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'status', condition: 'eq', keyValue: 'seed' }] },
      returnAll: false,
      limit: 3
    }
  }
});

const research = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Research and Extract',
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: `
const HF = $env.HF_TOKEN || '';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; KI-ToolcheckBot/1.0; +https://ki-toolcheck.de)', 'Accept-Language': 'de,en;q=0.8' };
const clean = (h) => String(h || '').replace(/<(script|style|noscript)[^>]*>[^]*?<\/(script|style|noscript)>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[\n\r\t]+/g, ' ').split(' ').filter(Boolean).join(' ');
const grab = async (url) => { try { const r = await this.helpers.httpRequest({ method: 'GET', url: url, headers: UA, timeout: 12000 }); return clean(typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { return ''; } };
const grabJina = async (url) => { try { const r = await this.helpers.httpRequest({ method: 'GET', url: 'https://r.jina.ai/' + url, headers: { 'User-Agent': UA['User-Agent'], 'Accept': 'text/plain' }, timeout: 25000 }); return clean(typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { return ''; } };
const grabRaw = async (url) => { try { const r = await this.helpers.httpRequest({ method: 'GET', url: url, headers: UA, timeout: 12000 }); return typeof r === 'string' ? r : ''; } catch (e) { return ''; } };
const norm = (s) => String(s || '').toLowerCase().split(' ').filter(Boolean).join(' ');
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const today = new Date().toISOString().slice(0, 10);
const SYS = 'Du extrahierst belegbare Fakten ueber ein KI-Tool aus Webseitentexten. Antworte NUR mit einem JSON-Objekt ohne Markdown. Felder: {"tagline_de":string|null,"price_from_eur":number|null,"price_currency":string|null,"free_plan":boolean|null,"german_ui":boolean|null,"server_location":string|null,"avv_available":boolean|null,"affiliate_program":boolean|null,"affiliate_note":string|null,"best_for":string|null,"evidence":{"price":string|null,"free_plan":string|null,"german_ui":string|null,"server_location":string|null,"avv":string|null,"affiliate":string|null}}. Regeln: Nur Angaben, die woertlich im Text stehen; bei Zweifel null. evidence = kurzes WOERTLICHES Zitat (6 bis 120 Zeichen) aus dem Text, das die Angabe belegt. price_from_eur = niedrigster BEZAHLTER Einstiegspreis pro Monat als Zahl in der Originalwaehrung, price_currency = EUR oder USD usw. free_plan = true nur wenn ein dauerhaft kostenloser Plan genannt wird (keine Testphase). tagline_de = eine sachliche deutsche Zeile (max 110 Zeichen) ohne Werbesprache. best_for = fuer wen das Tool laut Text gedacht ist (max 80 Zeichen, deutsch). affiliate_program = true wenn die Seite ein Affiliate-/Partnerprogramm bewirbt, false wenn es nachweisbar keins gibt, sonst null. affiliate_note = Konditionen/Provision kurz auf deutsch (max 120 Zeichen) oder null. Erfinde nichts.';
const fxCache = {};
const eurRate = async (cur) => {
  const c = String(cur || '').trim().toUpperCase();
  if (!c || c === 'EUR') return 1;
  if (!/^[A-Z]{3}$/.test(c)) return null;
  if (fxCache[c] === undefined) {
    try {
      const r = await this.helpers.httpRequest({ method: 'GET', url: 'https://api.frankfurter.app/latest?from=' + c + '&to=EUR', timeout: 10000 });
      const j = typeof r === 'string' ? JSON.parse(r) : r;
      fxCache[c] = j && j.rates && typeof j.rates.EUR === 'number' ? j.rates.EUR : null;
    } catch (e) { fxCache[c] = null; }
  }
  return fxCache[c];
};
const deadline = Date.now() + 52000;
let passed = 0;
const processOne = async (t) => {
  const isRev = t.reverify_requested === true;
  const base = { slug: t.slug, name: t.name, website_url: t.website_url, reverify: isRev, content_key: 'v' + (t.id != null ? 't' + t.id : String(t.slug).slice(0, 40)) + '-' + today.split('-').join('') + (isRev ? 'r' : '') };
  const done = (o) => { const r = Object.assign({}, base, o); if (r.tool_status === undefined) r.tool_status = isRev ? 'verified' : r.status_after; if (r.flag_next === undefined) r.flag_next = false; return r; };
  const skip = (note) => done({ status_after: 'seed', needs_review: false, flag_next: isRev, draft_json: JSON.stringify({ note: note }), review_notes: note, telegram_text: '' });
  if (!HF) return done({ status_after: 'needs_manual', needs_review: false, flag_next: isRev, draft_json: JSON.stringify({ note: 'HF_TOKEN fehlt' }), review_notes: 'automatisch: HF_TOKEN fehlt', telegram_text: '' });
  if (passed >= 3) return skip('Kontingent erreicht (3 in Review), naechster Lauf');
  if (Date.now() > deadline) return skip('Zeitlimit, naechster Lauf');
  const origin = String(t.website_url).split('/').slice(0, 3).join('/');
  const urls = [t.website_url, origin + '/pricing', origin + '/preise', origin + '/privacy', origin + '/datenschutz', origin + '/legal', origin + '/dpa', origin + '/security', origin + '/trust', origin + '/de/pricing', origin + '/en/pricing', origin + '/plans', origin + '/billing'].filter((u, i, a) => u && a.indexOf(u) === i);
  const pages = await Promise.all(urls.map(grab));
  const used = [];
  let corpus = '';
  pages.forEach((x, i) => { if (x.length > 200) { used.push(urls[i]); corpus += ' [QUELLE ' + urls[i] + '] ' + x.slice(0, 6000); } });
  if (corpus.length < 400 && Date.now() <= deadline) {
    const jurls = [t.website_url, origin + '/pricing', origin + '/en/pricing', origin + '/privacy', origin + '/terms'].filter((u, i, a) => u && a.indexOf(u) === i);
    const jp = await Promise.all(jurls.map(grabJina));
    jp.forEach((x, i) => { if (x.length > 200 && used.indexOf(jurls[i]) < 0) { used.push(jurls[i]); corpus += ' [QUELLE ' + jurls[i] + '] ' + x.slice(0, 6000); } });
  }
  if (Date.now() <= deadline) {
    const rawHome = await grabRaw(t.website_url);
    const aRe = /<a[^a-z][^>]*href=["']([^"']+)["'][^>]*>([^]*?)<.a>/gi;
    const affUrls = [];
    let am;
    while ((am = aRe.exec(rawHome)) !== null && affUrls.length < 3) {
      const h = String(am[1]); const tx = clean(am[2]);
      if (/(affiliate|referral|partner[- ]?program|partnerprogramm)/i.test(h + ' ' + tx)) {
        const u = h.indexOf('http') === 0 ? h : (h[0] === '/' ? origin + h : '');
        if (u && used.indexOf(u) < 0 && affUrls.indexOf(u) < 0) affUrls.push(u);
      }
    }
    const ap = await Promise.all(affUrls.map(grab));
    ap.forEach((x, i) => { if (x.length > 200) { used.push(affUrls[i]); corpus += ' [QUELLE ' + affUrls[i] + '] ' + x.slice(0, 6000); } });
  }
  corpus = corpus.slice(0, 34000);
  if (corpus.length < 400) return done({ status_after: 'needs_manual', needs_review: false, draft_json: JSON.stringify({ note: 'Seite nicht lesbar' }), review_notes: 'automatisch: keine Daten', telegram_text: '' });
  if (Date.now() > deadline) return skip('Zeitlimit vor LLM, naechster Lauf');
  let ai = null;
  try {
    const r = await this.helpers.httpRequest({ method: 'POST', url: 'https://router.huggingface.co/v1/chat/completions', headers: { Authorization: 'Bearer ' + HF, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'Qwen/Qwen2.5-72B-Instruct', temperature: 0, max_tokens: 700, messages: [{ role: 'system', content: SYS }, { role: 'user', content: 'Tool: ' + t.name + ' ' + corpus }] }), timeout: 30000 });
    const txt = (typeof r === 'string' ? JSON.parse(r) : r).choices[0].message.content;
    ai = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  } catch (e) { ai = null; }
  const hay = norm(corpus);
  const ok = (q) => typeof q === 'string' && q.length >= 6 && hay.indexOf(norm(q)) >= 0;
  const ev = (ai && ai.evidence) || {};
  const d = { tagline_de: ai && typeof ai.tagline_de === 'string' ? ai.tagline_de.slice(0, 110) : null, best_for: ai && typeof ai.best_for === 'string' ? ai.best_for.slice(0, 80) : null, price_from_eur: null, price_note: null, free_plan: null, german_ui: null, server_location: null, avv_available: null, dsgvo_status: 'unknown', evidence: {}, sources: used, corpus_excerpt: corpus.slice(0, 16000) };
  if (ai && ok(ev.price) && typeof ai.price_from_eur === 'number' && ai.price_from_eur > 0) { const cur = String(ai.price_currency || '').trim().toUpperCase(); if (cur === 'EUR') { d.price_from_eur = ai.price_from_eur; } else { const rate = await eurRate(cur); d.price_note = rate ? 'ab ' + ai.price_from_eur + ' ' + (cur || '?') + ' pro Monat (ca. ' + Math.round(ai.price_from_eur * rate * 100) / 100 + ' EUR)' : 'ab ' + ai.price_from_eur + ' ' + (cur || '?') + ' pro Monat (Originalwaehrung)'; } d.evidence.price = ev.price; }
  if (ai && ok(ev.free_plan) && typeof ai.free_plan === 'boolean') { d.free_plan = ai.free_plan; d.evidence.free_plan = ev.free_plan; }
  if (ai && ok(ev.german_ui) && typeof ai.german_ui === 'boolean') { d.german_ui = ai.german_ui; d.evidence.german_ui = ev.german_ui; }
  if (ai && ok(ev.server_location) && typeof ai.server_location === 'string') { d.server_location = ai.server_location.slice(0, 80); d.evidence.server_location = ev.server_location; }
  if (ai && ok(ev.avv) && typeof ai.avv_available === 'boolean') { d.avv_available = ai.avv_available; d.evidence.avv = ev.avv; }
  if (ai && ok(ev.affiliate) && typeof ai.affiliate_program === 'boolean') { d.affiliate_program = ai.affiliate_program; d.affiliate_note = typeof ai.affiliate_note === 'string' ? ai.affiliate_note.slice(0, 140) : null; d.evidence.affiliate = ev.affiliate; }
  const eu = /\b(eu|eea)\b|europ|deutschland|germany|frankfurt|ireland|irland|paris|amsterdam|netherlands/i.test(d.server_location || '');
  d.dsgvo_status = d.avv_available === true && eu ? 'green' : (d.avv_available === true || eu ? 'yellow' : 'unknown');
  const grounded = Object.keys(d.evidence).length;
  const line = (label, val, e) => label + ': <b>' + esc(val === null || val === undefined ? 'nicht belegt' : val) + '</b>' + (e ? '\n   <i>' + esc(String(e).slice(0, 100)) + '</i>' : '');
  const yn = (v) => (v === null ? null : (v ? 'ja' : 'nein'));
  d.reverify = isRev;
  const text = '<b>' + (isRev ? '♻️ Re-Check: ' : 'Tool-Check: ') + esc(t.name) + '</b>\n' + esc(t.website_url) + '\n\n' + esc(d.tagline_de || '(keine Tagline)') + '\n\n' + line('Preis ab', d.price_from_eur !== null ? d.price_from_eur + ' EUR/Monat' : d.price_note, d.evidence.price) + '\n' + line('Gratis-Plan', yn(d.free_plan), d.evidence.free_plan) + '\n' + line('Deutsche Oberflaeche', yn(d.german_ui), d.evidence.german_ui) + '\n' + line('Serverstandort', d.server_location, d.evidence.server_location) + '\n' + line('AVV', yn(d.avv_available), d.evidence.avv) + '\n' + line('Affiliate-Programm', d.affiliate_program == null ? (d.affiliate_note || null) : (yn(d.affiliate_program) + (d.affiliate_note ? ' - ' + d.affiliate_note : '')), d.evidence.affiliate) + '\nDSGVO-Ampel (Regel): <b>' + d.dsgvo_status + '</b>\n\nNur belegte Felder (woertliches Zitat auf der Seite gefunden) werden uebernommen.';
  if (grounded > 0) passed++;
  return done({ status_after: grounded > 0 ? 'pending_review' : 'needs_manual', needs_review: grounded > 0, draft_json: JSON.stringify(d), review_notes: grounded + ' belegte Felder', telegram_text: text });
};
const items = $input.all().map((i) => i.json);
const out = new Array(items.length);
let idx = 0;
const worker = async () => { while (idx < items.length) { const i = idx++; out[i] = await processOne(items[i]); } };
await Promise.all([worker(), worker(), worker()]);
return out.filter(Boolean).map((j) => ({ json: j }));
      `
    }
  }
});

const queueInsert = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Queue Proposal',
    parameters: {
      resource: 'row',
      operation: 'insert',
      dataTableId: { __rl: true, mode: 'id', value: '3Y72jmbbGVTyia9q', cachedResultName: 'kt_content_queue' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          content_key: expr('{{ $json.content_key }}'),
          type: 'tool_verify',
          title: expr('{{ $json.name }}'),
          tool_slugs_json: expr('{{ JSON.stringify([$json.slug]) }}'),
          status: expr('{{ $json.status_after }}'),
          draft_json: expr('{{ $json.draft_json }}'),
          review_notes: expr('{{ $json.review_notes }}'),
          created_at: expr('{{ $now.toISO() }}')
        },
        schema: [
          { id: 'content_key', displayName: 'content_key', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'type', displayName: 'type', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'title', displayName: 'title', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'tool_slugs_json', displayName: 'tool_slugs_json', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'draft_json', displayName: 'draft_json', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'review_notes', displayName: 'review_notes', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'created_at', displayName: 'created_at', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      }
    }
  }
});

const markTool = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Mark Tool Status',
    parameters: {
      resource: 'row',
      operation: 'update',
      dataTableId: { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' },
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr("{{ $('Research and Extract').item.json.slug }}") }] },
      columns: {
        mappingMode: 'defineBelow',
        value: { status: expr("{{ $('Research and Extract').item.json.status_after }}") },
        schema: [{ id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }]
      }
    }
  }
});

const needsReview = ifElse({
  version: 2.2,
  config: {
    name: 'Needs Review?',
    parameters: {
      conditions: {
        combinator: 'and',
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ leftValue: expr("{{ $('Research and Extract').item.json.needs_review }}"), rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }]
      }
    }
  }
});

const ask = node({
  type: 'n8n-nodes-base.telegram',
  version: 1.2,
  config: {
    name: 'Send Review Request',
    credentials: { telegramApi: newCredential('Telegram KI-Toolcheck', 'WuX91vmTZgePE2LM') },
    parameters: {
      resource: 'message',
      operation: 'sendMessage',
      chatId: '376793850',
      text: expr("{{ $('Research and Extract').item.json.telegram_text }}"),
      replyMarkup: 'inlineKeyboard',
      inlineKeyboard: {
        rows: [
          {
            row: {
              buttons: [
                { text: 'Freigeben', additionalFields: { callback_data: expr("{{ 'kt:a:' + $('Research and Extract').item.json.content_key }}") } },
                { text: 'Ablehnen', additionalFields: { callback_data: expr("{{ 'kt:r:' + $('Research and Extract').item.json.content_key }}") } }
              ]
            }
          }
        ]
      },
      additionalFields: { appendAttribution: false, parse_mode: 'HTML', disable_web_page_preview: true }
    }
  }
});

export default workflow('kt-01-tool-verify', 'KT_01_Tool_Verify')
  .add(manual)
  .to(loadSeeds)
  .add(daily)
  .to(loadSeeds)
  .add(loadSeeds)
  .to(research)
  .to(queueInsert)
  .to(markTool)
  .to(needsReview.onTrue(ask));
