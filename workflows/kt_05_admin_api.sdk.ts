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
if (['set_status', 'delete', 'reverify'].indexOf(action) < 0) return deny('bad action', 400);
const slugs = Array.isArray(b.slugs) ? b.slugs.map(function (s) { return String(s); }).filter(function (s) { return /^[a-z0-9-]{2,120}$/.test(s); }) : [];
if (!slugs.length || slugs.length > 200) return deny('no slugs', 400);
if (action === 'set_status' && b.status !== 'disabled' && b.status !== 'verified') return deny('bad status', 400);
return slugs.map(function (slug) { return { json: { action: action, slug: slug, status: action === 'set_status' ? b.status : undefined } }; });`,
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
    denied
      .onTrue(err)
      .onFalse(isSet.onTrue(setStatus.to(ok)).onFalse(isDel.onTrue(del.to(ok)).onFalse(reverify.to(ok)))),
  );
