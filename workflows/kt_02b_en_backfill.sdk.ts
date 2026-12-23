import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// KT_02b_EN_Backfill: einmaliger manueller Lauf. Uebersetzt fuer alle
// verified-Tools ohne content_en_json die belegten DE-Felder ins Englische
// (gleicher Prompt wie der EN-Pass in KT_01b "Generate Content"). Bleibt
// inaktiv als wiederverwendbarer Backfill.

const manual = trigger({
  type: 'n8n-nodes-base.manualTrigger',
  version: 1,
  config: { name: 'Manual Run' },
});

const load = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Load Verified Tools',
    parameters: {
      resource: 'row',
      operation: 'get',
      dataTableId: { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' },
      returnAll: true,
    },
  },
});

const translate = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Translate EN',
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: `const HF = $env.HF_TOKEN || '';
const SYS_EN = 'You translate a German software review JSON for ki-toolcheck.de into English. Reply ONLY with a JSON object without markdown: {"tagline_en":string,"best_for_en":string,"sections":[{"t":string,"p":[string]}],"faq":[{"q":string,"a":string}],"pros":[string],"cons":[string]}. Translate faithfully; keep brand names, prices, numbers and product names unchanged; do not add or remove facts; translate the DACH/German market context correctly (DSGVO->GDPR, AVV->DPA).';
const pending = [];
for (const it of $input.all()) {
  const r = it.json;
  if (r.status !== 'verified') continue;
  if (r.content_en_json && String(r.content_en_json).trim()) continue;
  let de = null;
  try { de = r.content_json ? JSON.parse(r.content_json) : null; } catch (e) { de = null; }
  let pros = [], cons = [];
  try { pros = JSON.parse(r.pros_json || '[]'); } catch (e) { pros = []; }
  try { cons = JSON.parse(r.cons_json || '[]'); } catch (e) { cons = []; }
  if (!de && !r.tagline_de && !r.best_for) continue;
  pending.push({ r, de, pros, cons });
}
// parallel uebersetzen (60s Task-Limit des Code-Nodes beachten)
const results = await Promise.all(pending.map(async ({ r, de, pros, cons }) => {
  try {
    const res = await this.helpers.httpRequest({ method: 'POST', url: 'https://router.huggingface.co/v1/chat/completions', headers: { Authorization: 'Bearer ' + HF, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'Qwen/Qwen2.5-72B-Instruct', temperature: 0.2, max_tokens: 4500, messages: [{ role: 'system', content: SYS_EN }, { role: 'user', content: JSON.stringify({ tagline: r.tagline_de || null, best_for: r.best_for || null, sections: de ? de.sections || [] : [], faq: de ? de.faq || [] : [], pros, cons }) }] }), timeout: 45000 });
    const txt = (typeof res === 'string' ? JSON.parse(res) : res).choices[0].message.content;
    const g = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
    const secs = Array.isArray(g.sections) ? g.sections.filter((s) => s && typeof s.t === 'string' && Array.isArray(s.p)).map((s) => ({ t: String(s.t).slice(0, 120), p: s.p.filter((x) => typeof x === 'string').map((x) => x.slice(0, 1500)) })) : [];
    const taglineEn = typeof g.tagline_en === 'string' && g.tagline_en.trim() ? g.tagline_en.trim().slice(0, 200) : '';
    const bestForEn = typeof g.best_for_en === 'string' && g.best_for_en.trim() ? g.best_for_en.trim().slice(0, 200) : '';
    if (!secs.length && !taglineEn && !bestForEn) return null;
    const faq = Array.isArray(g.faq) ? g.faq.filter((f) => f && f.q && f.a).slice(0, 6).map((f) => ({ q: String(f.q).slice(0, 160), a: String(f.a).slice(0, 600) })) : [];
    const enContent = secs.length ? { sections: secs, faq: faq } : null;
    const enPros = (Array.isArray(g.pros) ? g.pros : []).filter((x) => typeof x === 'string').slice(0, 5);
    const enCons = (Array.isArray(g.cons) ? g.cons : []).filter((x) => typeof x === 'string').slice(0, 5);
    return { slug: r.slug, name: r.name, tagline_en: taglineEn, best_for_en: bestForEn, content_en_json: enContent ? JSON.stringify(enContent) : '', pros_en_json: enPros.length ? JSON.stringify(enPros) : '', cons_en_json: enCons.length ? JSON.stringify(enCons) : '' };
  } catch (e) {
    return null;
  }
}));
return results.filter(Boolean).map((j) => ({ json: j }));
`,
    },
  },
});

const writeBack = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Write EN Fields',
    parameters: {
      resource: 'row',
      operation: 'update',
      dataTableId: { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' },
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') }] },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          tagline_en: expr('={{ $json.tagline_en }}'),
          best_for_en: expr('={{ $json.best_for_en }}'),
          content_en_json: expr('={{ $json.content_en_json }}'),
          pros_en_json: expr('={{ $json.pros_en_json }}'),
          cons_en_json: expr('={{ $json.cons_en_json }}'),
        },
        schema: [
          { id: 'tagline_en', displayName: 'tagline_en', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'best_for_en', displayName: 'best_for_en', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'content_en_json', displayName: 'content_en_json', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'pros_en_json', displayName: 'pros_en_json', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'cons_en_json', displayName: 'cons_en_json', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
        ],
      },
    },
  },
});

export default workflow('kt-02b-en-backfill', 'KT_02b_EN_Backfill')
  .add(manual)
  .to(load)
  .to(translate)
  .to(writeBack);
