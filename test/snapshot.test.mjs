import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSnapshot, isLocalSpec, readInventory, snapshotDigest, dshVersionOf } from '../lib/snapshot.js';

const bundles = [
  { name: '@deepseek-ai/dsh-base', version: '0.2.1-rc.5', availability: 'installation', enabled: true, official: false },
  { name: '@deepseek-ai/dsh-experimental-plugin-market-bundle', version: '0.2.1-rc.5', availability: 'installation', enabled: true, official: true, optional: true },
  { name: '@deepseek-ai/dsh-experimental-voice-input-bundle', version: '0.2.1-rc.5', availability: 'installation', enabled: false, official: true, optional: true },
  { name: '@deepseek-ai/dsh-headless', version: '0.2.1-rc.5', availability: 'installation', enabled: false, official: false },
  { name: '@local/dsh-mobile-sync', version: '2.3.0', availability: 'profile', enabled: true, installed: true, source: '@local/dsh-mobile-sync@link:/Users/a/mobile' },
  { name: '@local/dsh-session-manager', version: '1.0.0', availability: 'profile', enabled: false, installed: true, source: 'link:/Users/a/session' },
];

const plugins = [
  { patchId: 'ui-chat', moduleName: '@deepseek-ai/dsh-client-ui-chat', enabled: false, meta: { title: { zh: '对话' } } },
  { patchId: 'dsh-press', moduleName: 'dsh-press', enabled: true },
  { moduleName: 'no-patch-row', enabled: false },
];

test('inventory reads bundles and rows', async () => {
  const inventory = await readInventory({ listBundles: async () => bundles, listPlugins: async () => plugins });
  assert.equal(inventory.bundles.length, 6);
  assert.equal(inventory.plugins.length, 3);
});

test('snapshot keeps user-relevant bundles and all patchable rows', async () => {
  const inventory = await readInventory({ listBundles: async () => bundles, listPlugins: async () => plugins });
  const snapshot = buildSnapshot(inventory, { device: { id: 'd1', name: 'laptop' }, platform: 'darwin-arm64' });
  const names = snapshot.bundles.map((bundle) => bundle.name);
  assert.ok(names.includes('@local/dsh-mobile-sync'));
  assert.ok(names.includes('@deepseek-ai/dsh-experimental-voice-input-bundle'), 'disabled optional bundles carry a user choice');
  assert.ok(!names.includes('@deepseek-ai/dsh-headless'), 'disabled non-optional bundles are the default');
  assert.equal(snapshot.dsh, '0.2.1-rc.5');
  assert.equal(snapshot.rows.length, 2, 'rows without a patch target are not portable');
  assert.deepEqual(snapshot.rows.find((row) => row.patchId === 'ui-chat'), {
    patchId: 'ui-chat',
    moduleName: '@deepseek-ai/dsh-client-ui-chat',
    enabled: false,
    title: '对话',
  });

  const mobile = snapshot.bundles.find((bundle) => bundle.name === '@local/dsh-mobile-sync');
  assert.equal(mobile.local, true);
  assert.equal(mobile.enabled, true);
});

test('digest ignores the capture time', async () => {
  const inventory = await readInventory({ listBundles: async () => bundles, listPlugins: async () => plugins });
  const first = buildSnapshot(inventory, { device: { id: 'd1', name: 'laptop' } });
  const second = buildSnapshot(inventory, { device: { id: 'd1', name: 'laptop' } });
  second.at = first.at + 5000;
  assert.equal(snapshotDigest(first), snapshotDigest(second));
});

test('local spec detection', () => {
  assert.equal(isLocalSpec('link:/Users/a/x'), true);
  assert.equal(isLocalSpec('@local/x@link:/Users/a/x'), true);
  assert.equal(isLocalSpec('file:../x'), true);
  assert.equal(isLocalSpec('git+file:///tmp/x'), true);
  assert.equal(isLocalSpec('../x'), true);
  assert.equal(isLocalSpec('~/x'), true);
  assert.equal(isLocalSpec('.\\x'), true);
  assert.equal(isLocalSpec('..\\x'), true);
  assert.equal(isLocalSpec('~\\x'), true);
  assert.equal(isLocalSpec('\\rooted\\x'), true);
  assert.equal(isLocalSpec('\\\\server\\share\\x'), true);
  assert.equal(isLocalSpec('https://example.com/x.tgz'), false);
  assert.equal(isLocalSpec('@scope/pkg@1.0.0'), false);
  assert.equal(isLocalSpec(undefined), false);
});

test('dsh version comes from the base bundle', () => {
  assert.equal(dshVersionOf(bundles), '0.2.1-rc.5');
  assert.equal(dshVersionOf([]), undefined);
});
