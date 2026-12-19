import assert from 'node:assert/strict';
import test from 'node:test';
import { RelayError, deployRelayWorker } from '../lib/relay.js';

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

function cloudflare(overrides = {}) {
  const seen = [];
  const fetchImpl = async (url, init = {}) => {
    const path = url.replace('https://api.cloudflare.com/client/v4', '');
    seen.push({ path, method: init.method ?? 'GET', body: init.body });
    const custom = overrides[`${init.method ?? 'GET'} ${path}`];
    if (custom) return custom(init);
    if (path === '/user/tokens/verify') return json({ success: true, result: { status: 'active' } });
    if (path.startsWith('/accounts?per_page')) return json({ success: true, result: [{ id: 'acc1', name: 'Test Account' }] });
    if (path === '/accounts/acc1/storage/kv/namespaces?per_page=100') return json({ success: true, result: [] });
    if (path === '/accounts/acc1/storage/kv/namespaces') return json({ success: true, result: { id: 'ns1' } });
    if (path === '/accounts/acc1/workers/scripts/dsh-press') return json({ success: true, result: {} });
    if (path === '/accounts/acc1/workers/subdomain') return json({ success: true, result: { subdomain: 'frozmn' } });
    if (path === '/accounts/acc1/workers/scripts/dsh-press/subdomain') return json({ success: true });
    return json({ success: false, errors: [{ code: 9999, message: `unexpected ${path}` }] }, 404);
  };
  return { seen, fetchImpl };
}

test('deploys the worker, KV namespace, and workers.dev subdomain', async () => {
  const cf = cloudflare();
  const result = await deployRelayWorker({ token: 'cf-token', source: 'export default { fetch() {} }', fetchImpl: cf.fetchImpl });

  assert.equal(result.url, 'https://dsh-press.frozmn.workers.dev');
  assert.equal(result.namespaceId, 'ns1');
  assert.deepEqual(
    result.steps.map((step) => [step.name, step.ok]),
    [
      ['token', true],
      ['account', true],
      ['kv', true],
      ['worker', true],
      ['subdomain', true],
    ],
  );

  const upload = cf.seen.find((call) => call.method === 'PUT' && call.path.endsWith('/workers/scripts/dsh-press'));
  assert.ok(upload.body instanceof FormData);
  const metadata = JSON.parse(upload.body.get('metadata'));
  assert.equal(metadata.main_module, 'worker.mjs');
  assert.deepEqual(metadata.bindings, [{ type: 'kv_namespace', name: 'SYNC', namespace_id: 'ns1' }]);
  assert.ok(upload.body.get('worker.mjs'));
});

test('reuses an existing KV namespace and honours an explicit account', async () => {
  const cf = cloudflare({
    'GET /accounts/acc1/storage/kv/namespaces?per_page=100': () =>
      json({ success: true, result: [{ id: 'existing', title: 'dsh-press' }] }),
  });
  const result = await deployRelayWorker({ token: 'cf-token', accountId: 'acc1', source: 'x', fetchImpl: cf.fetchImpl });
  assert.equal(result.namespaceId, 'existing');
  assert.equal(cf.seen.some((call) => call.method === 'POST' && call.path.endsWith('/kv/namespaces')), false);
});

test('a rejected token and missing permission surface the Cloudflare message', async () => {
  await assert.rejects(
    deployRelayWorker({
      token: 'bad',
      source: 'x',
      fetchImpl: async () => json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, 403),
    }),
    (error) => error instanceof RelayError && /Authentication error/.test(error.message),
  );

  const cf = cloudflare({
    'POST /accounts/acc1/storage/kv/namespaces': () =>
      json({ success: false, errors: [{ code: 10014, message: 'workers_kv_storage write permission required' }] }, 403),
  });
  await assert.rejects(
    deployRelayWorker({ token: 'cf-token', source: 'x', fetchImpl: cf.fetchImpl }),
    /workers_kv_storage write permission required/,
  );
});

test('an account without a workers.dev subdomain still deploys the script', async () => {
  const cf = cloudflare({
    'GET /accounts/acc1/workers/subdomain': () => json({ success: true, result: {} }),
  });
  const result = await deployRelayWorker({ token: 'cf-token', source: 'x', fetchImpl: cf.fetchImpl });
  assert.equal(result.url, undefined);
  assert.equal(result.steps.find((step) => step.name === 'subdomain').ok, false);
});
