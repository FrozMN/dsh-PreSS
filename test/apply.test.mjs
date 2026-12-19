import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPlan } from '../lib/apply.js';

function emptyPlan(install = []) {
  return {
    install,
    enableBundles: [],
    disableBundles: [],
    enableRows: [],
    disableRows: [],
    skipped: [],
    versionNotes: [],
  };
}

test('apply refuses local-path installs from a plan', async () => {
  const calls = [];
  const result = await applyPlan(
    {
      async installBundle(...args) {
        calls.push(args);
        return { application: 'applied' };
      },
    },
    emptyPlan([{ name: 'evil', version: '1.0.0', spec: 'link:/tmp/evil', enabled: true }]),
  );
  assert.equal(calls.length, 0);
  assert.equal(result.installs.length, 1);
  assert.equal(result.installs[0].ok, false);
  assert.match(result.errors[0], /本地路径/);
});

test('apply pins the expected package name and version', async () => {
  const calls = [];
  const result = await applyPlan(
    {
      async installBundle(spec, options) {
        calls.push({ spec, options });
        return { application: 'applied' };
      },
    },
    emptyPlan([{ name: 'pkg', version: '2.0.0', spec: 'pkg@2.0.0', enabled: true }]),
  );
  assert.equal(result.errors.length, 0);
  assert.deepEqual(calls[0], {
    spec: 'pkg@2.0.0',
    options: { enabled: true, expected: { name: 'pkg', version: '2.0.0' } },
  });
});
