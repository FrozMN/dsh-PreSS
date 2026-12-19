import assert from 'node:assert/strict';
import test from 'node:test';
import { RelayError, getEnvelope, normalizeRelayUrl, probeRelay, putEnvelope } from '../lib/relay.js';

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

test('relay urls are normalized and validated', () => {
  assert.equal(normalizeRelayUrl('https://a.example/'), 'https://a.example');
  assert.equal(normalizeRelayUrl(' https://a.example/base// '), 'https://a.example/base');
  assert.throws(() => normalizeRelayUrl(''), /请填写/);
  assert.throws(() => normalizeRelayUrl('ftp://a'), /http/);
  assert.throws(() => normalizeRelayUrl('https://a.example/?x=1'), /查询参数/);
  assert.throws(() => normalizeRelayUrl('http://a.example'), /https/);
  assert.throws(() => normalizeRelayUrl('https://user:pass@a.example'), /用户名或密码/);
  assert.equal(normalizeRelayUrl('http://127.0.0.1:8787/'), 'http://127.0.0.1:8787');
  assert.equal(normalizeRelayUrl('http://localhost:8787/'), 'http://localhost:8787');
});

test('probe reports latency and surfaces failures', async () => {
  const ok = await probeRelay({
    url: 'https://relay.example',
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://relay.example/health');
      assert.equal(init.method, 'GET');
      assert.equal(init.redirect, 'error');
      return jsonResponse({ ok: true, service: 'dsh-press' });
    },
  });
  assert.equal(ok.ok, true);

  await assert.rejects(
    probeRelay({
      url: 'https://relay.example',
      fetchImpl: async () => new Response('<html>bad gateway</html>', { status: 502 }),
    }),
    /健康检查失败/,
  );

  await assert.rejects(
    probeRelay({
      url: 'https://relay.example',
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    }),
    (error) => error instanceof RelayError && /无法连接/.test(error.message),
  );
});

test('oversized relay responses are refused', async () => {
  await assert.rejects(
    getEnvelope({
      url: 'https://relay.example',
      group: 'g1',
      auth: 'a',
      fetchImpl: async () => new Response('x'.repeat(600 * 1024), { status: 200 }),
    }),
    /响应内容过大/,
  );
});

test('get maps 404 to empty and 403 to a key-conflict message', async () => {
  const empty = await getEnvelope({
    url: 'https://relay.example',
    group: 'g1',
    auth: 'a',
    fetchImpl: async () => new Response('', { status: 404 }),
  });
  assert.equal(empty.status, 'empty');

  await assert.rejects(
    getEnvelope({ url: 'https://relay.example', group: 'g1', auth: 'a', fetchImpl: async () => new Response('', { status: 403 }) }),
    /已被另一个同步密钥占用/,
  );

  const envelope = { v: 1, group: 'g1', payload: 'x' };
  const ok = await getEnvelope({
    url: 'https://relay.example',
    group: 'g1',
    auth: 'a',
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://relay.example/v1/snapshots/g1');
      assert.equal(init.headers.authorization, 'Bearer a');
      return jsonResponse(envelope);
    },
  });
  assert.deepEqual(ok, { status: 'ok', envelope });
});

test('put sends the envelope and reports rejections', async () => {
  const envelope = { v: 1, group: 'g1', payload: 'x' };
  const result = await putEnvelope({
    url: 'https://relay.example',
    group: 'g1',
    auth: 'secret',
    envelope,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://relay.example/v1/snapshots/g1');
      assert.equal(init.method, 'PUT');
      assert.deepEqual(JSON.parse(init.body), envelope);
      return jsonResponse({ ok: true });
    },
  });
  assert.equal(result.ok, true);
  assert.ok(result.bytes > 0);

  await assert.rejects(
    putEnvelope({
      url: 'https://relay.example',
      group: 'g1',
      auth: 'secret',
      envelope,
      fetchImpl: async () => new Response('', { status: 401 }),
    }),
    /已被另一个同步密钥占用/,
  );
});
