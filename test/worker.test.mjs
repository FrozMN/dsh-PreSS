import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker.mjs';

const GROUP = 'abcdefgh12345678';
const ORIGIN = 'https://relay.example';

function kv() {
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
}

function request(path, options = {}) {
  return new Request(`${ORIGIN}${path}`, options);
}

async function call(path, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return await worker.fetch(
    request(path, { method: body === undefined ? 'GET' : 'PUT', headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    { SYNC: kvEnv },
  );
}

let kvEnv;

test.beforeEach(() => {
  kvEnv = kv();
});

test('health endpoint answers without auth', async () => {
  const response = await worker.fetch(request('/health'), { SYNC: kv() });
  assert.equal(response.status, 200);
  const value = await response.json();
  assert.equal(value.ok, true);
});

test('envelope roundtrip is pinned to the first token', async () => {
  const envelope = { v: 1, group: GROUP, payload: 'ciphertext', at: 1730000000000 };

  const first = await call(`/v1/snapshots/${GROUP}`, 'token-one', envelope);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).ok, true);

  const read = await call(`/v1/snapshots/${GROUP}`, 'token-one');
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), envelope);

  const stolen = await call(`/v1/snapshots/${GROUP}`, 'token-two');
  assert.equal(stolen.status, 403);

  const overwrite = await call(`/v1/snapshots/${GROUP}`, 'token-two', envelope);
  assert.equal(overwrite.status, 403);

  const missing = await call('/v1/snapshots/zzzzzzzzzzzzzzzz', 'token-one');
  assert.equal(missing.status, 404);
});

test('requests without a token, with the wrong group, or oversized are refused', async () => {
  const anonymous = await worker.fetch(request(`/v1/snapshots/${GROUP}`), { SYNC: kvEnv });
  assert.equal(anonymous.status, 401);

  const wrongGroup = await call(`/v1/snapshots/${GROUP}`, 'token-one', { v: 1, group: 'another-group', payload: 'x' });
  assert.equal(wrongGroup.status, 400);

  const badJson = await worker.fetch(
    request(`/v1/snapshots/${GROUP}`, {
      method: 'PUT',
      headers: { authorization: 'Bearer token-one', 'content-type': 'application/json' },
      body: 'not json',
    }),
    { SYNC: kvEnv },
  );
  assert.equal(badJson.status, 400);

  const huge = await call(`/v1/snapshots/${GROUP}`, 'token-one', { v: 1, group: GROUP, payload: 'x'.repeat(210 * 1024) });
  assert.equal(huge.status, 413);
});

test('delete removes the group for the pinned token only', async () => {
  const envelope = { v: 1, group: GROUP, payload: 'ciphertext' };
  await call(`/v1/snapshots/${GROUP}`, 'token-one', envelope);

  const denied = await worker.fetch(
    request(`/v1/snapshots/${GROUP}`, { method: 'DELETE', headers: { authorization: 'Bearer token-two' } }),
    { SYNC: kvEnv },
  );
  assert.equal(denied.status, 403);

  const removed = await worker.fetch(
    request(`/v1/snapshots/${GROUP}`, { method: 'DELETE', headers: { authorization: 'Bearer token-one' } }),
    { SYNC: kvEnv },
  );
  assert.equal(removed.status, 200);

  const after = await call(`/v1/snapshots/${GROUP}`, 'token-one');
  assert.equal(after.status, 404);
});

test('unknown paths and methods are reported', async () => {
  const notFound = await worker.fetch(request('/nope'), { SYNC: kvEnv });
  assert.equal(notFound.status, 404);

  const method = await worker.fetch(
    request(`/v1/snapshots/${GROUP}`, { method: 'PATCH', headers: { authorization: 'Bearer token-one' } }),
    { SYNC: kvEnv },
  );
  assert.equal(method.status, 405);

  const noKv = await worker.fetch(request(`/v1/snapshots/${GROUP}`, { headers: { authorization: 'Bearer token-one' } }), {});
  assert.equal(noKv.status, 500);
});