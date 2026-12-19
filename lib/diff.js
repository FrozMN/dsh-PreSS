/**
 * Compare a remote snapshot with the local inventory and produce a plan.
 *
 * The plan is pure data: the UI shows it before anything changes, and
 * `apply.js` executes it. Nothing here touches the profile.
 */
import { isLocalSpec, readInventory } from './snapshot.js';

export const SELF_NAME = 'dsh-press';

// Keep both the current id and the pre-lowercase id so an upgraded device can
// never sync its own row or a lingering copy of the earlier package name.
const SELF_PREFIXES = [SELF_NAME, '@local/dsh-press', 'dsh-PreSS', '@local/dsh-PreSS'];

function asString(value) {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * @param {object} remote snapshot document
 * @param {{ bundles: any[], plugins: any[] }} local inventory
 */
export function planSync(remote, local) {
  const localBundles = new Map();
  for (const bundle of local.bundles) localBundles.set(bundle.name, bundle);

  const localRowsByPatch = new Map();
  const localRowsByModule = new Map();
  for (const row of local.plugins) {
    if (typeof row.patchId === 'string') localRowsByPatch.set(row.patchId, row);
    if (typeof row.moduleName === 'string') {
      if (!localRowsByModule.has(row.moduleName)) localRowsByModule.set(row.moduleName, row);
    }
  }

  const plan = {
    install: [],
    enableBundles: [],
    disableBundles: [],
    enableRows: [],
    disableRows: [],
    skipped: [],
    versionNotes: [],
    unchanged: 0,
    remote: {
      device: {
        id: asString(remote?.device?.id),
        name: asString(remote?.device?.name),
      },
      at: typeof remote?.at === 'number' && Number.isFinite(remote.at) ? remote.at : undefined,
      dsh: asString(remote?.dsh),
      bundles: Array.isArray(remote?.bundles) ? remote.bundles.length : 0,
      rows: Array.isArray(remote?.rows) ? remote.rows.length : 0,
    },
  };

  for (const entry of Array.isArray(remote?.bundles) ? remote.bundles : []) {
    const name = asString(entry?.name);
    if (name === undefined) continue;
    if (isSelf(name)) continue;
    const version = asString(entry.version);
    const spec = asString(entry.spec);
    const known = localBundles.get(name);
    if (!known) {
      if (!entry.enabled) continue;
      // Never trust the remote `local` flag alone: a crafted snapshot could
      // label a local path as reproducible and make the plugin manager install
      // from that path. Local sources are never portable across devices.
      if (entry.local === true || isLocalSpec(spec)) {
        plan.skipped.push({
          kind: 'bundle',
          name,
          reason: 'local-path',
          message: '本地链接插件：另一台设备没有同样的源码目录，需要先手动安装',
        });
        continue;
      }
      if (spec !== undefined) {
        plan.install.push({
          name,
          version,
          spec,
          enabled: entry.enabled === true,
        });
        continue;
      }
      if (entry.availability === 'installation') {
        plan.enableBundles.push({ name, version, selection: true });
        continue;
      }
      plan.skipped.push({
        kind: 'bundle',
        name,
        reason: 'no-install-spec',
        message: '没有可用的安装来源（版本未知且不是官方内置插件）',
      });
      continue;
    }

    if (known.version && version && known.version !== version) {
      plan.versionNotes.push({ name, local: known.version, remote: version });
    }
    const want = entry.enabled === true;
    const have = known.enabled === true;
    if (want === have) {
      plan.unchanged += 1;
      continue;
    }
    if (want) plan.enableBundles.push({ name, version: known.version });
    else plan.disableBundles.push({ name, version: known.version });
  }

  for (const entry of Array.isArray(remote?.rows) ? remote.rows : []) {
    if (typeof entry?.patchId !== 'string' || entry.patchId === '') continue;
    if (isSelf(entry.moduleName) || isSelf(entry.patchId)) continue;
    const known =
      localRowsByPatch.get(entry.patchId) ??
      (typeof entry.moduleName === 'string' ? localRowsByModule.get(entry.moduleName) : undefined);
    if (!known || typeof known.patchId !== 'string') continue;
    if (typeof known.entryId !== 'string' || known.entryId === '') {
      plan.skipped.push({
        kind: 'row',
        name: known.patchId,
        moduleName: known.moduleName,
        reason: 'no-entry-id',
        message: '该插件行没有可控制的活动条目，已跳过',
      });
      continue;
    }
    const want = entry.enabled === true;
    const have = known.enabled === true;
    if (want === have) continue;
    const item = {
      patchId: known.patchId,
      entryId: known.entryId,
      moduleName: asString(known.moduleName) ?? asString(entry.moduleName),
      title: asString(known.title) ?? asString(entry.title),
    };
    if (want) plan.enableRows.push(item);
    else plan.disableRows.push(item);
  }

  return plan;
}

export function isSelf(name) {
  const value = String(name ?? '');
  return SELF_PREFIXES.some((prefix) => value === prefix || value.startsWith(`${prefix}/`));
}

/** True when applying the plan would change something on this device. */
export function planHasChanges(plan) {
  if (!plan) return false;
  return (
    plan.install.length > 0 ||
    plan.enableBundles.length > 0 ||
    plan.disableBundles.length > 0 ||
    plan.enableRows.length > 0 ||
    plan.disableRows.length > 0
  );
}

/**
 * Automatic application is allowed only when it cannot install new code.
 * Installation of a remote-selected package always waits for explicit
 * confirmation in the local UI.
 */
export function canAutoApply(plan) {
  return planHasChanges(plan) && (plan.install?.length ?? 0) === 0;
}

export function planCounts(plan) {
  if (!plan) return { install: 0, enable: 0, disable: 0, rowsOn: 0, rowsOff: 0, skipped: 0, total: 0 };
  const install = plan.install.length;
  const enable = plan.enableBundles.length;
  const disable = plan.disableBundles.length;
  const rowsOn = plan.enableRows.length;
  const rowsOff = plan.disableRows.length;
  return {
    install,
    enable,
    disable,
    rowsOn,
    rowsOff,
    skipped: plan.skipped.length,
    total: install + enable + disable + rowsOn + rowsOff,
  };
}

export { readInventory };
