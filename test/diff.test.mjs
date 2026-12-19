import assert from 'node:assert/strict';
import test from 'node:test';
import { planSync, planCounts, planHasChanges, isSelf, canAutoApply } from '../lib/diff.js';

function inventory(bundles, plugins) {
  return { bundles, plugins };
}

test('missing registry bundle is planned for install', () => {
  const local = inventory(
    [{ name: '@deepseek-ai/dsh-base', version: '1.0.0', availability: 'installation', enabled: true }],
    [],
  );
  const remote = {
    bundles: [
      { name: '@deepseek-ai/dsh-base', version: '1.0.0', enabled: true, availability: 'installation' },
      { name: 'dsh-market-thing', version: '2.0.0', enabled: true, availability: 'profile', spec: 'dsh-market-thing@2.0.0' },
    ],
    rows: [],
  };
  const plan = planSync(remote, local);
  assert.equal(plan.install.length, 1);
  assert.equal(plan.install[0].spec, 'dsh-market-thing@2.0.0');
  assert.equal(planHasChanges(plan), true);
});

test('local-linked plugin on another device is skipped with a reason', () => {
  const local = inventory([], []);
  const remote = {
    bundles: [
      { name: '@local/dsh-mobile-sync', version: '2.3.0', enabled: true, availability: 'profile', spec: 'link:/Users/a/dsh-mobile-sync', local: true },
    ],
    rows: [],
  };
  const plan = planSync(remote, local);
  assert.equal(plan.install.length, 0);
  assert.equal(plan.skipped.length, 1);
  assert.equal(plan.skipped[0].reason, 'local-path');
});

test('remote snapshots cannot mark a local source as portable', () => {
  const local = inventory([], []);
  const remote = {
    bundles: [
      { name: '@local/one', version: '1.0.0', enabled: true, availability: 'profile', spec: 'link:/Users/a/one', local: false },
      { name: 'two', version: '1.0.0', enabled: true, availability: 'profile', spec: 'file:../two' },
    ],
    rows: [],
  };
  const plan = planSync(remote, local);
  assert.equal(plan.install.length, 0);
  assert.equal(plan.skipped.filter((item) => item.reason === 'local-path').length, 2);
});

test('enabled-state differences become bundle toggles', () => {
  const local = inventory(
    [
      { name: 'a', enabled: true, availability: 'installation', version: '1' },
      { name: 'b', enabled: false, availability: 'installation', version: '1' },
    ],
    [],
  );
  const remote = {
    bundles: [
      { name: 'a', enabled: false, availability: 'installation', version: '1' },
      { name: 'b', enabled: true, availability: 'installation', version: '1' },
    ],
    rows: [],
  };
  const plan = planSync(remote, local);
  assert.deepEqual(plan.disableBundles.map((item) => item.name), ['a']);
  assert.deepEqual(plan.enableBundles.map((item) => item.name), ['b']);
  assert.equal(plan.unchanged, 0);
});

test('rows follow the patch id, then the module name', () => {
  const local = inventory(
    [],
    [
      { entryId: 'entry-ui-chat', patchId: 'ui-chat', moduleName: '@deepseek-ai/dsh-client-ui-chat', enabled: true },
      { entryId: 'entry-old-id', patchId: 'old-id', moduleName: '@x/legacy', enabled: true },
      { entryId: 'entry-keep-off', patchId: 'keep-off', moduleName: '@x/off', enabled: false },
    ],
  );
  const remote = {
    bundles: [],
    rows: [
      { patchId: 'ui-chat', moduleName: '@deepseek-ai/dsh-client-ui-chat', enabled: false },
      { patchId: 'renamed-id', moduleName: '@x/legacy', enabled: false },
      { patchId: 'keep-off', moduleName: '@x/off', enabled: false },
      { patchId: 'missing-row', moduleName: '@x/missing', enabled: false },
    ],
  };
  const plan = planSync(remote, local);
  assert.deepEqual(plan.disableRows.map((item) => item.patchId).sort(), ['old-id', 'ui-chat']);
  assert.equal(plan.enableRows.length, 0);
});

test('self rows and bundles are never touched', () => {
  const local = inventory(
    [{ name: 'dsh-press', enabled: false, availability: 'profile', version: '0.1.0' }],
    [{ patchId: 'dsh-press', moduleName: 'dsh-press', enabled: true }],
  );
  const remote = {
    bundles: [{ name: 'dsh-press', enabled: false, availability: 'profile', version: '0.1.0' }],
    rows: [{ patchId: 'dsh-press', moduleName: 'dsh-press', enabled: false }],
  };
  const plan = planSync(remote, local);
  assert.equal(planHasChanges(plan), false);
  assert.equal(isSelf('dsh-press'), true);
  assert.equal(isSelf('dsh-press/client'), true);
  assert.equal(isSelf('@local/dsh-press'), true);
  assert.equal(isSelf('dsh-PreSS'), true);
  assert.equal(isSelf('dsh-PreSS/client'), true);
  assert.equal(isSelf('@local/dsh-PreSS'), true);
  assert.equal(isSelf('@local/other'), false);
});

test('version differences are reported but not acted on', () => {
  const local = inventory([{ name: 'x', enabled: true, availability: 'profile', version: '1.0.0' }], []);
  const remote = { bundles: [{ name: 'x', enabled: true, availability: 'profile', version: '2.0.0', spec: 'x@2.0.0' }], rows: [] };
  const plan = planSync(remote, local);
  assert.equal(plan.install.length, 0);
  assert.equal(plan.versionNotes.length, 1);
  assert.deepEqual(planCounts(plan), { install: 0, enable: 0, disable: 0, rowsOn: 0, rowsOff: 0, skipped: 0, total: 0 });
});

test('automatic apply never installs new packages', () => {
  const local = inventory(
    [{ name: 'enabled-bundle', enabled: false, availability: 'installation', version: '1' }],
    [],
  );
  const withInstall = planSync(
    {
      bundles: [
        { name: 'enabled-bundle', enabled: true, availability: 'installation', version: '1' },
        { name: 'new-plugin', version: '1.0.0', enabled: true, availability: 'profile', spec: 'new-plugin@1.0.0' },
      ],
      rows: [],
    },
    local,
  );
  assert.equal(canAutoApply(withInstall), false);

  const togglesOnly = planSync(
    { bundles: [{ name: 'enabled-bundle', enabled: true, availability: 'installation', version: '1' }], rows: [] },
    local,
  );
  assert.equal(canAutoApply(togglesOnly), true);
  assert.equal(canAutoApply({ install: [], enableBundles: [], disableBundles: [], enableRows: [], disableRows: [] }), false);
});
