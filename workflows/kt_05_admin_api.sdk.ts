const hook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.2,
  config: { name: 'Admin Request', parameters: { httpMethod: 'POST', path: 'kt-admin', authentication: 'none', responseMode: 'responseNode' } },
});

const route = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Auth + Route',
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: `const item = $input.first().json;
const headers = item.headers || {};
const deny = (error, code) => [{ json: { action: '_deny', error: error, code: code } }];
if (!$env.KT_ADMIN_KEY || headers['x-kt-admin-key'] !== $env.KT_ADMIN_KEY) return deny('unauthorized', 401);
const b = item.body || {};
const action = String(b.action || '');
if (['set_status', 'delete', 'reverify', 'set_affiliate', 'get'].indexOf(action) < 0) return deny('bad action', 400);
const slugs = Array.isArray(b.slugs) ? b.slugs.map(function (s) { return String(s); }).filter(function (s) { return /^[a-z0-9-]{2,120}$/.test(s); }) : [];
if (!slugs.length || slugs.length > 200) return deny('no slugs', 400);
if (action === 'set_status' && b.status !== 'disabled' && b.status !== 'verified') return deny('bad status', 400);
let au = null, cn = null, aflag = false, aflagSet = false;
if (action === 'set_affiliate') {
  if (b.affiliate_url === undefined) return deny('affiliate_url required', 400);
  if (b.affiliate_url !== null && (typeof b.affiliate_url !== 'string' || b.affiliate_url.length > 500 || (b.affiliate_url !== '' && !/^https?:\\/\\//i.test(b.affiliate_url)))) return deny('bad affiliate_url', 400);
  if (b.commission_note !== undefined && b.commission_note !== null && (typeof b.commission_note !== 'string' || b.commission_note.length > 300)) return deny('bad commission_note', 400);
  if (b.affiliate_program !== undefined && typeof b.affiliate_program !== 'boolean') return deny('bad affiliate_program', 400);
  au = typeof b.affiliate_url === 'string' && b.affiliate_url !== '' ? b.affiliate_url : null;
  cn = typeof b.commission_note === 'string' && b.commission_note !== '' ? b.commission_note.slice(0, 300) : null;
  aflag = typeof b.affiliate_program === 'boolean' ? b.affiliate_program : (au !== null);
  aflagSet = typeof b.affiliate_program === 'boolean' || au !== null;
}
return slugs.map(function (slug) { return { json: { action: action, slug: slug, slugs: slugs, status: action === 'set_status' ? b.status : undefined, affiliate_url: au, commission_note: cn, affiliate_flag: aflag, affiliate_flag_set: aflagSet } }; });`,
    },
  },
});

const denied = ifElse({
  version: 2.2,
  config: {
    name: 'Denied?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ leftValue: expr('{{ $json.action }}'), operator: { type: 'string', operation: 'equals' }, rightValue: '_deny' }],
        combinator: 'and',
      },
    },
  },
});

const isSet = ifElse({
  version: 2.2,
  config: {
    name: 'Set Status?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ leftValue: expr('{{ $json.action }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'set_status' }],
        combinator: 'and',
      },
    },
  },
});

const isDel = ifElse({
  version: 2.2,
  config: {
    name: 'Delete?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ leftValue: expr('{{ $json.action }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'delete' }],
        combinator: 'and',
      },
    },
  },
});

const isAffiliate = ifElse({
  version: 2.2,
  config: {
    name: 'Set Affiliate?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ leftValue: expr('{{ $json.action }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'set_affiliate' }],
        combinator: 'and',
      },
    },
  },
});

const isFlag = ifElse({
  version: 2.2,
  config: {
    name: 'Flag?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [
          { leftValue: expr("={{ $('Auth + Route').item.json.affiliate_flag_set }}"), operator: { type: 'boolean', operation: 'true', singleValue: true } },
        ],
        combinator: 'and',
      },
    },
  },
});

const isGet = ifElse({
  version: 2.2,
  config: {
    name: 'Get?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ leftValue: expr('{{ $json.action }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'get' }],
        combinator: 'and',
      },
    },
  },
});

const isImmediate = ifElse({
  version: 2.2,
  config: {
    name: 'Immediate?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ leftValue: expr('{{ $json.slugs.length }}'), operator: { operation: 'lte', type: 'number' }, rightValue: 3 }],
        combinator: 'and',
      },
    },
  },
});

const table = { __rl: true, mode: 'id', value: 'fXCLMkEsFxkLb1hi', cachedResultName: 'kt_tools' };

const setStatus = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Set Status',
    parameters: {
      resource: 'row',
      operation: 'update',
      dataTableId: table,
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') }] },
      columns: {
        mappingMode: 'defineBelow',
        value: { status: expr('{{ $json.status }}') },
        schema: [{ id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }],
      },
    },
  },
});

const del = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Delete Tool',
    parameters: {
      resource: 'row',
      operation: 'deleteRows',
      dataTableId: table,
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') }] },
    },
  },
});

const setAffiliate = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Set Affiliate',
    parameters: {
      resource: 'row',
      operation: 'update',
      dataTableId: table,
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') }] },
      columns: {
        mappingMode: 'defineBelow',
        value: { affiliate_url: expr('{{ $json.affiliate_url }}'), commission_note: expr('{{ $json.commission_note }}') },
        schema: [
          { id: 'affiliate_url', displayName: 'affiliate_url', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'commission_note', displayName: 'commission_note', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
        ],
      },
    },
  },
});

const setAffiliateFlag = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Set Affiliate Flag',
    parameters: {
      resource: 'row',
      operation: 'update',
      dataTableId: table,
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') }] },
      columns: {
        mappingMode: 'defineBelow',
        value: { affiliate_program: expr("={{ $('Auth + Route').item.json.affiliate_flag }}") },
        schema: [{ id: 'affiliate_program', displayName: 'affiliate_program', required: false, defaultMatch: false, display: true, type: 'boolean', canBeUsedToMatch: true }],
      },
    },
  },
});

const getRows = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Get Tool Rows',
    parameters: {
      resource: 'row',
      operation: 'get',
      dataTableId: table,
      matchType: 'allConditions',
      filters: { conditions: [{ keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') }] },
      returnAll: false,
      limit: 1,
    },
  },
});

const collectAffiliate = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Collect Affiliate',
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: `const tools = $input.all().map(function (i) { const r = i.json; return { slug: r.slug, affiliate_url: r.affiliate_url || null, affiliate_program: r.affiliate_program === undefined ? null : r.affiliate_program, commission_note: r.commission_note || null }; });
return [{ json: { tools: tools } }];`,
    },
  },
});

const callReverify = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.2,
  config: {
    name: 'Call Reverify',
    parameters: {
      contentType: 'json',
      headerParameters: { parameters: [{ name: 'x-kt-admin-key', value: expr('={{ $env.KT_ADMIN_KEY }}') }] },
      jsonBody: expr('={{ JSON.stringify({ slugs: $json.slugs }) }}'),
      method: 'POST',
      options: { timeout: 15000 },
      sendBody: true,
      sendHeaders: true,
      specifyBody: 'json',
      url: 'https://n8n.mafrapi.eu/webhook/kt-reverify',
    },
    executeOnce: true,
  },
});

const reverify = node({
  type: 'n8n-nodes-base.dataTable',
  version: 1.1,
  config: {
    name: 'Request Reverify',
    parameters: {
      resource: 'row',
      operation: 'update',
      dataTableId: table,
      matchType: 'allConditions',
      filters: {
        conditions: [
          { keyName: 'slug', condition: 'eq', keyValue: expr('{{ $json.slug }}') },
          { keyName: 'status', condition: 'eq', keyValue: 'verified' },
        ],
      },
      columns: {
        mappingMode: 'defineBelow',
        value: { reverify_requested: true },
        schema: [{ id: 'reverify_requested', displayName: 'reverify_requested', required: false, defaultMatch: false, display: true, type: 'boolean', canBeUsedToMatch: true }],
      },
    },
  },
});

const ok = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: { name: 'Respond OK', parameters: { respondWith: 'json', responseBody: expr("{{ JSON.stringify({ ok: true, affected: $input.all().length }) }}") } },
});

const respondData = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: { name: 'Respond Data', parameters: { respondWith: 'json', responseBody: expr("={{ JSON.stringify({ ok: true, tools: $json.tools }) }}") } },
});

const err = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: 'Respond Error',
    parameters: {
      respondWith: 'json',
      responseBody: expr("{{ JSON.stringify({ ok: false, error: $json.error }) }}"),
      options: { responseCode: expr('{{ $json.code }}') },
    },
  },
});

export default workflow('kt_05_admin_api', 'KT_05_Admin_API', { settings: { timezone: 'Europe/Berlin' } })
  .add(hook)
  .to(route)
  .to(
    denied.onTrue(err).onFalse(
      isSet.onTrue(setStatus.to(ok)).onFalse(
        isDel.onTrue(del.to(ok)).onFalse(
          isAffiliate
            .onTrue(setAffiliate.to(isFlag.onTrue(setAffiliateFlag.to(ok)).onFalse(ok)))
            .onFalse(isGet.onTrue(getRows.to(collectAffiliate).to(respondData)).onFalse(isImmediate.onTrue(callReverify.to(ok)).onFalse(reverify.to(ok)))),
        ),
      ),
    ),
  );
