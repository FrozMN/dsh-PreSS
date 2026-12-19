import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { Readable } from 'node:stream';
import { apply } from '../index.js';
import worker from '../worker.mjs';

const STATE_PATH = '/dsh-press/api/state';
const ACTION_PATH = '/dsh-press/api/action';
const OWNER_PEER = { principal: { kind: 'owner' } };

function memoryCredentials() {
  const store = new Map();
  return {
    store,
    async readRecord(key) {
      return store.get(key);
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(store.get(key));
      store.set(key, next);
      return next;
    },
    async deleteRecord(key) {
      store.delete(key);
    },
  };
}

function makeCtx({ pluginManager, credentials = memoryCredentials() }) {
  const routes = new Map();
  const ctx = {
    logger: { warn() {}, info() {} },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    credentials,
    get(name) {
      return name === 'pluginManager' ? pluginManager : undefined;
    },
    effect(fn) {
      return fn();
    },
  };
  apply(ctx, { enabled: true });
  return { ctx, routes, credentials };
}

async function call(routes, path, { method = 'GET', body, peer = OWNER_PEER } = {}) {
  const route = routes.get(path);
  assert.ok(route, `route ${path} is registered`);
  const handler = route.handler;
  const req = new Readable({ read() {} });
  req.method = method;
  req.headers = {};
  if (body !== undefined) req.push(JSON.stringify(body));
  req.push(null);
  const res = {
    status: 0,
    payload: '',
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    end(chunk) {
      this.payload = chunk === undefined ? '' : String(chunk);
    },
  };
  await handler(req, res, peer);
  return { status: res.status, json: res.payload === '' ? undefined : JSON.parse(res.payload) };
}

function action(routes, name, payload = {}) {
  return call(routes, ACTION_PATH, { method: 'POST', body: { action: name, ...payload } });
}

function fakePluginManager(bundles, plugins) {
  const calls = [];
  return {
    calls,
    bundles,
    plugins,
    async listBundles() {
      return bundles;
    },
    async listPlugins() {
      return plugins;
    },
    async installBundle(spec, options) {
      calls.push({ kind: 'install', spec, options });
      const at = spec.lastIndexOf('@');
      const name = at > 0 ? spec.slice(0, at) : spec;
      const version = at > 0 ? spec.slice(at + 1) : undefined;
      bundles.push({ name, version, availability: 'profile', installed: true, enabled: options?.enabled !== false });
      return { application: 'applied' };
    },
    async setBundleEnabled(name, enabled) {
      calls.push({ kind: 'bundle', name, enabled });
      const found = bundles.find((bundle) => bundle.name === name);
      if (found) found.enabled = enabled;
      return { application: 'applied' };
    },
    async setPluginEnabled(id, enabled) {
      calls.push({ kind: 'row', id, enabled });
      const found = plugins.find((plugin) => plugin.entryId === id);
      if (found) found.enabled = enabled;
      return { application: 'applied' };
    },
  };
}

function inventoryA() {
  const bundles = [
    { name: '@deepseek-ai/dsh-base', version: '0.2.1-rc.5', availability: 'installation', enabled: true },
    { name: '@deepseek-ai/dsh-experimental-plugin-market-bundle', version: '0.2.1-rc.5', availability: 'installation', enabled: true, official: true, optional: true },
    { name: '@local/dsh-mobile-sync', version: '2.3.0', availability: 'profile', enabled: true, source: 'link:/Users/a/mobile' },
  ];
  const plugins = [
    {
      entryId: 'entry-ui-chat',
      patchId: 'ui-chat',
      moduleName: '@deepseek-ai/dsh-client-ui-chat',
      enabled: false,
    },
  ];
  return { bundles, plugins };
}

function inventoryB() {
  const bundles = [
    { name: '@deepseek-ai/dsh-base', version: '0.2.1-rc.5', availability: 'installation', enabled: true },
    { name: '@deepseek-ai/dsh-experimental-plugin-market-bundle', version: '0.2.1-rc.5', availability: 'installation', enabled: false, official: true, optional: true },
  ];
  const plugins = [
    {
      entryId: 'entry-ui-chat',
      patchId: 'ui-chat',
      moduleName: '@deepseek-ai/dsh-client-ui-chat',
      enabled: true,
    },
  ];
  return { bundles, plugins };
}

test('state starts without a key and reflects a saved key', async () => {
  const pm = fakePluginManager(...Object.values(inventoryA()));
  const { routes } = makeCtx({ pluginManager: pm });

  const initial = await call(routes, STATE_PATH);
  assert.equal(initial.status, 200);
  assert.equal(initial.json.key.configured, false);
  assert.equal(initial.json.local.bundles, 3);

  const saved = await action(routes, 'set-key', { key: 'a-long-enough-key' });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.state.key.configured, true);
  assert.match(saved.json.state.key.label, /^[a-z0-9]{5}-[a-z0-9]{5}$/);

  const tooShort = await action(routes, 'set-key', { key: 'short' });
  assert.equal(tooShort.status, 400);
  assert.match(tooShort.json.error.message, /至少需要 8/);
});

test('a sync code carries the plan from one device to another', async () => {
  const pmA = fakePluginManager(...Object.values(inventoryA()));
  const deviceA = makeCtx({ pluginManager: pmA });
  await action(deviceA.routes, 'set-key', { key: 'shared-secret-key' });

  const made = await action(deviceA.routes, 'make-code');
  assert.equal(made.status, 200);
  const code = made.json.code;
  assert.ok(code.startsWith('DSHSYNC1:'));

  const pmB = fakePluginManager(...Object.values(inventoryB()));
  const deviceB = makeCtx({ pluginManager: pmB });
  await action(deviceB.routes, 'set-key', { key: 'shared-secret-key' });

  const imported = await action(deviceB.routes, 'import-code', { code });
  assert.equal(imported.status, 200);
  const pending = imported.json.state.pending;
  assert.equal(pending.counts.enable, 1, 'market bundle should be selected on B');
  assert.equal(pending.counts.disable, 0);
  assert.equal(pending.counts.rowsOn, 0);
  assert.equal(pending.counts.rowsOff, 1, 'ui-chat is disabled on A');
  assert.equal(pending.counts.skipped, 1, 'the local link bundle cannot be reproduced');

  const applied = await action(deviceB.routes, 'apply');
  assert.equal(applied.status, 200);
  assert.deepEqual(
    pmB.calls.map((entry) => [entry.kind, entry.name ?? entry.id, entry.enabled]),
    [
      ['bundle', '@deepseek-ai/dsh-experimental-plugin-market-bundle', true],
      ['row', 'entry-ui-chat', false],
    ],
  );
  assert.equal(applied.json.state.pending, null);
});

test('a code from another key is refused', async () => {
  const pmA = fakePluginManager(...Object.values(inventoryA()));
  const deviceA = makeCtx({ pluginManager: pmA });
  await action(deviceA.routes, 'set-key', { key: 'key-for-device-a' });
  const code = (await action(deviceA.routes, 'make-code')).json.code;

  const pmB = fakePluginManager(...Object.values(inventoryB()));
  const deviceB = makeCtx({ pluginManager: pmB });
  await action(deviceB.routes, 'set-key', { key: 'key-for-device-b' });
  const imported = await action(deviceB.routes, 'import-code', { code });
  assert.equal(imported.status, 400);
  assert.match(imported.json.error.message, /另一个同步组/);
});

test('push and pull work end to end against the relay worker', async (t) => {
  const kv = (() => {
    const map = new Map();
    return {
      async get(key) {
        return map.has(key) ? map.get(key) : null;
      },
      async put(key, value) {
        map.set(key, value);
      },
      async delete(key) {
        map.delete(key);
      },
    };
  })();

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const request = new Request(`http://127.0.0.1${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const response = await worker.fetch(request, { SYNC: kv });
    const buffer = Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(buffer);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const relayUrl = `http://127.0.0.1:${server.address().port}`;

  const pmA = fakePluginManager(...Object.values(inventoryA()));
  const deviceA = makeCtx({ pluginManager: pmA });
  await action(deviceA.routes, 'set-key', { key: 'relay-shared-secret' });
  await action(deviceA.routes, 'save-relay', { url: relayUrl });

  const tested = await action(deviceA.routes, 'test-relay');
  assert.equal(tested.status, 200);
  assert.equal(tested.json.result.ok, true);

  const pushed = await action(deviceA.routes, 'push');
  assert.equal(pushed.status, 200);
  assert.ok(pushed.json.result.bytes > 0);

  const pmB = fakePluginManager(...Object.values(inventoryB()));
  const deviceB = makeCtx({ pluginManager: pmB });
  await action(deviceB.routes, 'set-key', { key: 'relay-shared-secret' });
  await action(deviceB.routes, 'save-relay', { url: relayUrl });

  const pulled = await action(deviceB.routes, 'pull');
  assert.equal(pulled.status, 200);
  assert.equal(pulled.json.state.pending.counts.enable, 1);
  assert.equal(pulled.json.state.pending.source, 'relay');

  const applied = await action(deviceB.routes, 'apply');
  assert.equal(applied.status, 200);
  assert.equal(applied.json.result.errors.length, 0);
  assert.deepEqual(pmB.calls.map((entry) => entry.kind), ['bundle', 'row']);

  const wrongKey = makeCtx({ pluginManager: fakePluginManager(...Object.values(inventoryB())) });
  await action(wrongKey.routes, 'set-key', { key: 'a-different-secret' });
  await action(wrongKey.routes, 'save-relay', { url: relayUrl });
  const denied = await action(wrongKey.routes, 'pull');
  assert.equal(denied.status, 404, 'a different key derives a different, empty group');
  assert.match(denied.json.error.message, /还没有这个同步组/);
});

test('settings can be saved after a reload that follows a cleared key', async () => {
  const credentials = memoryCredentials();
  const first = makeCtx({ pluginManager: fakePluginManager(...Object.values(inventoryA())), credentials });
  await action(first.routes, 'set-key', { key: 'key-to-clear' });
  assert.equal((await action(first.routes, 'clear-key')).status, 200);

  const second = makeCtx({ pluginManager: fakePluginManager(...Object.values(inventoryA())), credentials });
  const stateAfterReload = await call(second.routes, STATE_PATH);
  assert.equal(stateAfterReload.json.key.configured, false);

  const auto = await action(second.routes, 'set-auto', { pull: false, minutes: 15 });
  assert.equal(auto.status, 200);
  assert.equal(auto.json.state.auto.minutes, 15);

  const cleared = await action(second.routes, 'clear-history');
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.state.history.length, 0);
});

test('the state endpoint is GET-only', async () => {
  const pm = fakePluginManager(...Object.values(inventoryA()));
  const { routes } = makeCtx({ pluginManager: pm });
  const response = await call(routes, STATE_PATH, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.json.error.code, 'method-not-allowed');
});

test('non-owner callers are rejected', async () => {
  const pm = fakePluginManager(...Object.values(inventoryA()));
  const { routes } = makeCtx({ pluginManager: pm });

  for (const route of routes.values()) {
    assert.equal(route.auth, 'required');
  }
  const nonOwner = await call(routes, STATE_PATH, { peer: { principal: { kind: 'guest' } } });
  assert.equal(nonOwner.status, 403);
  const anonymous = await call(routes, STATE_PATH, { peer: null });
  assert.equal(anonymous.status, 403);
});
