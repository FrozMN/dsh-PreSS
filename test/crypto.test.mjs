import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authOf,
  decodeCode,
  deriveMaster,
  encodeCode,
  groupLabel,
  groupOf,
  openEnvelope,
  sealEnvelope,
  sealPayload,
  openPayload,
  assertPassphrase,
} from '../lib/crypto.js';

test('same passphrase derives the same group and auth', async () => {
  const a = await deriveMaster('  correct horse  battery  ');
  const b = await deriveMaster('correct horse battery');
  assert.equal(groupOf(a), groupOf(b));
  assert.equal(authOf(a), authOf(b));
  assert.equal(groupOf(a).length, 26);
  assert.match(groupLabel(groupOf(a)), /^[a-z0-9]{5}-[a-z0-9]{5}$/);
});

test('different passphrases land in different groups', async () => {
  const a = await deriveMaster('alpha-passphrase');
  const b = await deriveMaster('beta-passphrase');
  assert.notEqual(groupOf(a), groupOf(b));
});

test('passphrase is validated on normalized length', () => {
  assert.throws(() => assertPassphrase('short'), /至少需要 8/);
  assert.equal(assertPassphrase('  eightchars '), 'eightchars');
});

test('payload roundtrip and tamper detection', async () => {
  const master = await deriveMaster('roundtrip-key');
  const group = groupOf(master);
  const document = { v: 1, bundles: [{ name: '@local/x', enabled: true }], rows: [] };
  const sealed = sealPayload(master, group, document);
  assert.deepEqual(openPayload(master, group, sealed), document);

  const broken = `${sealed.slice(0, -4)}AAAA`;
  assert.throws(() => openPayload(master, group, broken), /无法解密/);

  const other = await deriveMaster('another-roundtrip-key');
  assert.throws(() => openPayload(other, groupOf(other), sealed), /无法解密/);
});

test('sync code roundtrip rejects a different key', async () => {
  const master = await deriveMaster('code-key-one');
  const group = groupOf(master);
  const envelope = sealEnvelope(master, group, { v: 1, bundles: [], rows: [] });
  assert.deepEqual(Object.keys(envelope).sort(), ['group', 'payload', 'v']);
  const code = encodeCode(envelope);
  assert.ok(code.startsWith('DSHSYNC1:'));
  assert.equal(decodeCode(code).group, group);
  assert.deepEqual(openEnvelope(master, decodeCode(code)), { v: 1, bundles: [], rows: [] });

  const other = await deriveMaster('code-key-two');
  assert.throws(() => openEnvelope(other, decodeCode(code)), /另一个同步组/);
});

test('decompression is bounded against gzip bombs', async () => {
  const master = await deriveMaster('bounded-decompression-key');
  const group = groupOf(master);
  const sealed = sealPayload(master, group, {
    v: 1,
    bundles: [],
    rows: [],
    pad: 'x'.repeat(3 * 1024 * 1024),
  });
  assert.throws(() => openPayload(master, group, sealed), /无法解密/);
});

test('broken codes fail with a readable message', () => {
  assert.throws(() => decodeCode('hello'), /不是一段/);
  assert.throws(() => decodeCode('DSHSYNC1:!!!!'), /损坏/);
});
