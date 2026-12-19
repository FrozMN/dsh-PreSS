/**
 * Read the local profile's plugin inventory and turn it into a portable
 * snapshot: which bundles are installed/selected, and which individual rows
 * the user turned off.
 *
 * The snapshot deliberately carries no configuration, no credentials and no
 * plugin source. It is a list of names, versions, and on/off state.
 */
import { createHash } from 'node:crypto';

/** A `link:`/`file:`/absolute-path install cannot be reproduced elsewhere. */
export function isLocalSpec(source) {
  const value = String(source ?? '');
  if (value === '') return false;
  const lower = value.toLowerCase();
  if (lower.includes('link:')) return true;
  if (lower.includes('file:')) return true;
  if (
    value.startsWith('/') ||
    value.startsWith('./') ||
    value.startsWith('../') ||
    value.startsWith('.\\') ||
    value.startsWith('..\\') ||
    value.startsWith('~/') ||
    value.startsWith('~\\')
  ) {
    return true;
  }
  if (/^[A-Za-z]:[\\/]/.test(value)) return true;
  if (value.startsWith('\\')) return true;
  return false;
}

function isRegistrySpec(source) {
  const value = String(source ?? '').trim();
  if (value === '' || isLocalSpec(value)) return false;
  return !value.startsWith('git+') && !value.startsWith('http://') && !value.startsWith('https://');
}

function installSpecOf(bundle) {
  if (bundle?.installTarget?.spec) return bundle.installTarget.spec;
  const source = String(bundle?.source ?? '').trim();
  if (source !== '' && isRegistrySpec(source)) return source;
  if (source !== '' && isLocalSpec(source)) return source;
  if (bundle?.availability === 'profile' && bundle?.version) return `${bundle.name}@${bundle.version}`;
  return undefined;
}

/**
 * Read every bundle and row the running profile knows about.
 * @param {{ listBundles?: Function, listPlugins?: Function }} pluginManager
 */
export async function readInventory(pluginManager) {
  if (!pluginManager || typeof pluginManager.listBundles !== 'function') {
    throw new Error('插件管理器不可用：当前 profile 没有加载 pluginManager 服务');
  }
  const [bundles, plugins] = await Promise.all([
    pluginManager.listBundles(),
    typeof pluginManager.listPlugins === 'function' ? pluginManager.listPlugins() : Promise.resolve([]),
  ]);
  const rows = [];
  for (const plugin of Array.isArray(plugins) ? plugins : []) {
    rows.push({
      patchId: plugin?.patchId,
      entryId: plugin?.entryId,
      moduleName: plugin?.moduleName,
      enabled: plugin?.enabled !== false,
      title: titleOf(plugin?.meta?.title),
    });
  }
  rows.sort((a, b) => String(a.patchId ?? a.moduleName).localeCompare(String(b.patchId ?? b.moduleName)));
  return {
    bundles: Array.isArray(bundles) ? bundles : [],
    plugins: rows,
  };
}

function titleOf(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return value.zh ?? value.en ?? Object.values(value)[0];
  return undefined;
}

export function dshVersionOf(bundles) {
  const base = bundles.find((bundle) => bundle?.name === '@deepseek-ai/dsh-base');
  return base?.version ?? undefined;
}

/**
 * Build the snapshot document from an inventory.
 * @param {Awaited<ReturnType<typeof readInventory>>} inventory
 * @param {{ device: { id: string, name: string }, platform?: string }} meta
 */
export function buildSnapshot(inventory, meta) {
  const bundles = [];
  for (const bundle of inventory.bundles) {
    const official = bundle?.official === true;
    const optional = bundle?.optional === true;
    const include =
      bundle?.availability === 'profile' ||
      bundle?.enabled === true ||
      (official && optional);
    if (!include) continue;
    const source = String(bundle?.source ?? '');
    const spec = installSpecOf(bundle);
    bundles.push({
      name: bundle.name,
      version: bundle.version ?? undefined,
      enabled: bundle.enabled === true,
      availability: bundle.availability ?? 'unknown',
      official,
      optional,
      spec,
      local: isLocalSpec(source) || isLocalSpec(spec),
    });
  }
  bundles.sort((a, b) => a.name.localeCompare(b.name));

  const rows = inventory.plugins
    .filter((plugin) => typeof plugin.patchId === 'string' && plugin.patchId !== '')
    .map((plugin) => ({
      patchId: plugin.patchId,
      moduleName: plugin.moduleName,
      enabled: plugin.enabled === true,
      title: plugin.title,
    }));

  return {
    v: 1,
    at: Date.now(),
    device: { id: meta.device.id, name: meta.device.name },
    platform: meta.platform,
    dsh: dshVersionOf(inventory.bundles),
    bundles,
    rows,
  };
}

export function snapshotDigest(document) {
  const { at: _at, ...stable } = document;
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex').slice(0, 16);
}
