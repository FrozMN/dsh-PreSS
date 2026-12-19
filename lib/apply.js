/**
 * Execute a plan produced by `diff.js` through the live plugin manager.
 *
 * Every step is isolated: one failing install or toggle does not stop the
 * rest, and the caller receives one result row per attempted change.
 */
import { isLocalSpec } from './snapshot.js';

function messageOf(error) {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return 'unknown error';
  }
}

function changeMessage(change) {
  const error = change?.error;
  if (!error) return undefined;
  const detail = error.diagnostic ? `：${error.diagnostic}` : '';
  return `${error.code ?? 'error'}${detail}`;
}

function isApplied(change) {
  const application = change?.application;
  return application !== 'failed' && application !== 'cancelled' && application !== 'overridden';
}

function notAppliedMessage(change, fallback) {
  return (
    changeMessage(change) ??
    (change?.application === 'overridden'
      ? '被更高优先级配置覆盖'
      : change?.application === 'cancelled'
        ? '操作已取消'
        : fallback)
  );
}

/**
 * @param {object} pluginManager live `ctx.pluginManager`
 * @param {ReturnType<import('./diff.js').planSync>} plan
 * @param {{ self?: string, onProgress?: (message: string) => void }} [options]
 */
export async function applyPlan(pluginManager, plan, options = {}) {
  const result = { installs: [], bundles: [], rows: [], errors: [] };
  if (!pluginManager) throw new Error('插件管理器不可用');
  const progress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

  for (const item of plan.install) {
    progress(`安装 ${item.name}@${item.version ?? '?'}`);
    if (typeof item.spec !== 'string' || item.spec === '') {
      result.installs.push({ name: item.name, version: item.version, ok: false, message: '缺少有效的安装来源' });
      result.errors.push(`${item.name}: 缺少有效的安装来源`);
      continue;
    }
    if (isLocalSpec(item.spec)) {
      const message = '本地路径插件不能从远程快照安装';
      result.installs.push({ name: item.name, version: item.version, ok: false, message });
      result.errors.push(`${item.name}: ${message}`);
      continue;
    }
    try {
      const installOptions = { enabled: item.enabled !== false };
      if (
        typeof item.name === 'string' &&
        item.name !== '' &&
        typeof item.version === 'string' &&
        item.version !== ''
      ) {
        installOptions.expected = { name: item.name, version: item.version };
      }
      const change = await pluginManager.installBundle(item.spec, installOptions);
      const ok = isApplied(change);
      const entry = {
        name: item.name,
        version: item.version,
        ok,
        application: change?.application,
        message: ok ? undefined : notAppliedMessage(change, '安装失败'),
      };
      result.installs.push(entry);
      if (!ok) result.errors.push(`${item.name}: ${entry.message}`);
    } catch (error) {
      const message = messageOf(error);
      result.installs.push({ name: item.name, version: item.version, ok: false, message });
      result.errors.push(`${item.name}: ${message}`);
    }
  }

  const bundleOps = [
    ...plan.enableBundles.map((item) => ({ ...item, enabled: true })),
    ...plan.disableBundles.map((item) => ({ ...item, enabled: false })),
  ];
  for (const item of bundleOps) {
    progress(`${item.enabled ? '选中' : '取消选中'} ${item.name}`);
    try {
      const change = await pluginManager.setBundleEnabled(item.name, item.enabled);
      const ok = isApplied(change);
      result.bundles.push({
        name: item.name,
        enabled: item.enabled,
        ok,
        application: change?.application,
        message: ok ? undefined : notAppliedMessage(change, '切换失败'),
      });
      if (!ok) result.errors.push(`${item.name}: ${notAppliedMessage(change, '切换失败')}`);
    } catch (error) {
      const message = messageOf(error);
      result.bundles.push({ name: item.name, enabled: item.enabled, ok: false, message });
      result.errors.push(`${item.name}: ${message}`);
    }
  }

  const rowOps = [
    ...plan.enableRows.map((item) => ({ ...item, enabled: true })),
    ...plan.disableRows.map((item) => ({ ...item, enabled: false })),
  ];
  for (const item of rowOps) {
    progress(`${item.enabled ? '启用' : '停用'} ${item.title ?? item.moduleName ?? item.patchId}`);
    try {
      const change = await pluginManager.setPluginEnabled(item.entryId, item.enabled);
      const ok = isApplied(change);
      result.rows.push({
        patchId: item.patchId,
        entryId: item.entryId,
        moduleName: item.moduleName,
        enabled: item.enabled,
        ok,
        application: change?.application,
        message: ok ? undefined : notAppliedMessage(change, '切换失败'),
      });
      if (!ok) result.errors.push(`${item.moduleName ?? item.patchId}: ${notAppliedMessage(change, '切换失败')}`);
    } catch (error) {
      const message = messageOf(error);
      result.rows.push({ patchId: item.patchId, enabled: item.enabled, ok: false, message });
      result.errors.push(`${item.moduleName ?? item.patchId}: ${message}`);
    }
  }

  return result;
}
