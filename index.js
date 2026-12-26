/**
 * dsh-PreSS — Host half (plugin inventory synchronization).
 *
 * Keeps the installed plugin set identical across devices that share a sync
 * key. Two transports, one payload:
 *
 *   - manual:  `DSHSYNC1:` sync codes (copy on one device, paste on another)
 *   - relay:   an encrypted envelope pushed to / pulled from an HTTPS relay
 *              (the bundled Cloudflare Worker, or any compatible endpoint)
 *
 * The key never leaves the device: the local credential store keeps only the
 * PBKDF2-derived master, and the relay only ever sees AES-256-GCM ciphertext.
 *
 * Routes (owner-only):
 *   GET  /dsh-press/api/state
 *   POST /dsh-press/api/action
 */
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  assertPassphrase,
  authOf,
  decodeCode,
  deriveMaster,
  encodeCode,
  groupLabel,
  groupOf,
  normalizePassphrase,
  openEnvelope,
  sealEnvelope,
  KEY_VERSION,
} from './lib/crypto.js';
import { buildSnapshot, readInventory, snapshotDigest } from './lib/snapshot.js';
import { SELF_NAME, canAutoApply, planCounts, planHasChanges, planSync } from './lib/diff.js';
import { applyPlan } from './lib/apply.js';
import {
  deployRelayWorker,
  getEnvelope,
  normalizeRelayUrl,
  probeRelay,
  putEnvelope,
  readWorkerSource,
} from './lib/relay.js';

export const inject = ['webServer', 'credentials'];

const API_PREFIX = '/dsh-press/api';
const STATE_PATH = `${API_PREFIX}/state`;
const ACTION_PATH = `${API_PREFIX}/action`;
const RECORD_KEY = 'dsh-press/settings';
const MAX_BODY_BYTES = 256 * 1024;
const HISTORY_LIMIT = 20;
const VERSION = '0.1.1';

class ActionError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
    this.status = status;
  }
}

function messageOf(error) {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return 'unknown error';
  }
}

function logWarn(ctx, message, error) {
  try {
    const line = `[dsh-press] ${message}`;
    if (ctx.logger?.warn) ctx.logger.warn(error === undefined ? line : `${line}: ${messageOf(error)}`);
    else console.warn(line, error ?? '');
  } catch {
    /* logging must never break an action */
  }
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

function failure(code, message, detail) {
  return { ok: false, error: { code, message, ...(detail === undefined ? {} : { detail }) } };
}

async function readJsonBody(req) {
  return await new Promise((resolvePromise, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolvePromise(value);
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        finish(new ActionError('body-too-large', '请求内容过大', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (text.trim() === '') {
        finish(undefined, {});
        return;
      }
      try {
        finish(undefined, JSON.parse(text));
      } catch {
        finish(new ActionError('bad-json', '请求内容不是有效的 JSON'));
      }
    });
    req.on('error', (error) => finish(error));
  });
}

export function apply(ctx, config = {}) {
  if (config?.enabled === false) return;

  const state = {
    settings: undefined,
    pending: null,
    relay: { state: 'unknown', message: '', at: 0 },
    probing: false,
    busy: false,
    writeQueue: Promise.resolve(),
  };

  const device = {
    id: randomUUID(),
    name: safeHostname(),
    platform: `${process.platform}-${process.arch}`,
  };

  function safeHostname() {
    try {
      return os.hostname() || 'dsh-device';
    } catch {
      return 'dsh-device';
    }
  }

  function pluginManager() {
    return typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  }

  async function readSettings() {
    if (state.settings !== undefined) return state.settings;
    let payload;
    try {
      const record = await ctx.credentials?.readRecord?.(RECORD_KEY);
      payload = record?.kind === 'grant' ? record.payload : record;
    } catch (error) {
      logWarn(ctx, '读取本地设置失败', error);
    }
    const settings = {
      v: 1,
      device: { id: typeof payload?.device?.id === 'string' ? payload.device.id : device.id, name: typeof payload?.device?.name === 'string' ? payload.device.name : device.name },
      keyVersion: typeof payload?.keyVersion === 'number' ? payload.keyVersion : KEY_VERSION,
      relay: { url: typeof payload?.relay?.url === 'string' ? payload.relay.url : '' },
      auto: {
        pull: payload?.auto?.pull === true,
        minutes: clampMinutes(payload?.auto?.minutes),
      },
      history: Array.isArray(payload?.history) ? payload.history.slice(-HISTORY_LIMIT) : [],
      last: payload?.last && typeof payload.last === 'object' ? payload.last : {},
    };
    // Never keep `master: undefined`: the credential store rejects payloads JSON cannot represent.
    if (typeof payload?.master === 'string' && payload.master !== '') settings.master = payload.master;
    state.settings = settings;
    return settings;
  }

  async function saveSettings(next) {
    state.settings = next;
    const write = state.writeQueue.catch(() => {}).then(async () => {
      if (typeof ctx.credentials?.modifyRecord !== 'function') {
        throw new Error('当前 profile 没有可用的凭据存储，设置只在本次运行内有效');
      }
      const payload = JSON.parse(JSON.stringify(next));
      await ctx.credentials.modifyRecord(RECORD_KEY, async () => ({
        kind: 'grant',
        payload,
      }));
    });
    state.writeQueue = write;
    await write;
  }

  function history(settings, entry) {
    const next = [...(settings.history ?? []), { at: Date.now(), ...entry }].slice(-HISTORY_LIMIT);
    settings.history = next;
    return settings;
  }

  function masterOf(settings) {
    if (typeof settings.master !== 'string' || settings.master === '') {
      throw new ActionError('no-key', '还没有设置同步密钥');
    }
    return Buffer.from(settings.master, 'base64');
  }

  async function snapshotNow() {
    const manager = pluginManager();
    if (!manager) throw new ActionError('no-plugin-manager', '插件管理器不可用，无法读取插件清单', 503);
    const inventory = await readInventory(manager);
    const document = buildSnapshot(inventory, { device: settingsDevice(), platform: device.platform });
    return {
      document,
      inventory,
      digest: snapshotDigest(document),
    };
  }

  function settingsDevice() {
    const current = state.settings?.device;
    return {
      id: typeof current?.id === 'string' && current.id !== '' ? current.id : device.id,
      name: typeof current?.name === 'string' && current.name !== '' ? current.name : device.name,
    };
  }

  async function accountInfo() {
    const service = typeof ctx.get === 'function' ? ctx.get('deepseekAccount') : undefined;
    if (!service || typeof service.getState !== 'function') return { available: false, signedIn: false };
    try {
      const view = await service.getState();
      const signedIn = view?.status === 'credential-stored';
      let userId;
      if (signedIn && typeof service.getDeviceIdentity === 'function') {
        const identity = await service.getDeviceIdentity();
        if (typeof identity?.userId === 'string') userId = identity.userId;
      }
      return { available: true, signedIn, userId };
    } catch {
      return { available: true, signedIn: false };
    }
  }

  async function publicState(extra = {}) {
    const settings = await readSettings();
    const keyConfigured = typeof settings.master === 'string' && settings.master !== '';
    const master = keyConfigured ? Buffer.from(settings.master, 'base64') : undefined;
    const group = master ? groupOf(master) : '';
    let local;
    try {
      const { document, digest } = await snapshotNow();
      const disabled = document.rows.filter((row) => row.enabled === false).length;
      local = {
        at: document.at,
        digest,
        dsh: document.dsh,
        bundles: document.bundles.length,
        rows: document.rows.length,
        disabledRows: disabled,
        list: document.bundles.map((bundle) => ({
          name: bundle.name,
          version: bundle.version,
          enabled: bundle.enabled,
          availability: bundle.availability,
          local: bundle.local === true,
          official: bundle.official === true,
          optional: bundle.optional === true,
        })),
        disabledRowList: document.rows
          .filter((row) => row.enabled === false)
          .map((row) => ({ patchId: row.patchId, moduleName: row.moduleName, title: row.title })),
      };
    } catch (error) {
      local = { error: messageOf(error) };
    }

    return {
      ok: true,
      version: VERSION,
      self: SELF_NAME,
      device: settingsDevice(),
      key: keyConfigured
        ? { configured: true, group, label: groupLabel(group) }
        : { configured: false, group: '', label: '' },
      relay: {
        url: settings.relay?.url ?? '',
        configured: (settings.relay?.url ?? '') !== '',
        status: state.relay,
      },
      auto: settings.auto,
      account: await accountInfo(),
      local,
      pending: state.pending
        ? {
            at: state.pending.at,
            fetchedAt: state.pending.fetchedAt,
            source: state.pending.source,
            digest: state.pending.digest,
            remote: state.pending.plan.remote,
            plan: state.pending.plan,
            counts: planCounts(state.pending.plan),
            changed: planHasChanges(state.pending.plan),
          }
        : null,
      history: [...(settings.history ?? [])].reverse(),
      busy: state.busy,
      ...extra,
    };
  }

  async function updateKey(passphrase) {
    const normalized = assertPassphrase(passphrase);
    const master = await deriveMaster(normalized);
    const settings = await readSettings();
    settings.master = master.toString('base64');
    settings.keyVersion = KEY_VERSION;
    settings.last = { ...settings.last };
    state.pending = null;
    state.relay = { state: 'unknown', message: '', at: 0 };
    await saveSettings(settings);
    return groupLabel(groupOf(master));
  }

  async function setPending(remote, source) {
    const manager = pluginManager();
    if (!manager) throw new ActionError('no-plugin-manager', '插件管理器不可用', 503);
    const inventory = await readInventory(manager);
    const plan = planSync(remote, inventory);
    state.pending = {
      at: remote?.at ?? Date.now(),
      fetchedAt: Date.now(),
      source,
      digest: snapshotDigest(remote),
      plan,
    };
    return state.pending;
  }

  async function doPush() {
    const settings = await readSettings();
    const master = masterOf(settings);
    const url = normalizeRelayUrl(settings.relay?.url ?? '');
    const group = groupOf(master);
    const { document } = await snapshotNow();
    const envelope = sealEnvelope(master, group, document);
    const result = await putEnvelope({ url, group, auth: authOf(master), envelope });
    const digest = snapshotDigest(document);
    settings.last = { ...settings.last, push: { at: Date.now(), digest, bytes: result.bytes } };
    history(settings, { kind: 'push', ok: true, message: `已推送 ${document.bundles.length} 个插件到中转（${formatBytes(result.bytes)}）` });
    await saveSettings(settings);
    return { bytes: result.bytes, digest, bundles: document.bundles.length };
  }

  async function doPull() {
    const settings = await readSettings();
    const master = masterOf(settings);
    const url = normalizeRelayUrl(settings.relay?.url ?? '');
    const group = groupOf(master);
    const fetched = await getEnvelope({ url, group, auth: authOf(master) });
    if (fetched.status === 'empty') {
      throw new ActionError('empty', '中转还没有这个同步组的快照：请先在另一台设备点「推送」', 404);
    }
    const remote = openEnvelope(master, fetched.envelope);
    const pending = await setPending(remote, 'relay');
    settings.last = {
      ...settings.last,
      pull: { at: Date.now(), digest: pending.digest, remoteAt: remote?.at ?? 0 },
    };
    history(settings, {
      kind: 'pull',
      ok: true,
      message: planHasChanges(pending.plan)
        ? `已拉取快照：${planCounts(pending.plan).total} 项待应用`
        : '已拉取快照：本机已是最新',
    });
    await saveSettings(settings);
    return { pending: state.pending };
  }

  async function doApply() {
    if (state.pending === null) throw new ActionError('nothing-pending', '没有待应用的变更，请先拉取或导入同步码');
    const manager = pluginManager();
    if (!manager) throw new ActionError('no-plugin-manager', '插件管理器不可用', 503);
    const pending = state.pending;
    const result = await applyPlan(manager, pending.plan);
    state.pending = null;
    const settings = await readSettings();
    const applied = planCounts(pending.plan).total;
    history(settings, {
      kind: 'apply',
      ok: result.errors.length === 0,
      message:
        result.errors.length === 0
          ? `已应用 ${applied} 项变更`
          : `已应用 ${applied} 项，${result.errors.length} 项失败`,
    });
    await saveSettings(settings);
    return result;
  }

  async function doImportCode(code) {
    const settings = await readSettings();
    const master = masterOf(settings);
    const envelope = decodeCode(code);
    const remote = openEnvelope(master, envelope);
    const pending = await setPending(remote, 'code');
    history(settings, {
      kind: 'import',
      ok: true,
      message: planHasChanges(pending.plan)
        ? `已导入同步码：${planCounts(pending.plan).total} 项待应用`
        : '已导入同步码：本机已是最新',
    });
    await saveSettings(settings);
    return { pending: state.pending };
  }

  async function doState() {
    const settings = await readSettings();
    if (settings.relay?.url && state.relay.state === 'unknown' && !state.probing) {
      // Probe in the background: an unreachable relay must not delay the panel.
      state.probing = true;
      state.relay = { state: 'checking', message: '', at: 0 };
      void probeRelay({ url: settings.relay.url })
        .then((probe) => {
          state.relay = { state: 'ok', message: `${probe.latencyMs} ms`, at: Date.now() };
        })
        .catch((error) => {
          state.relay = { state: 'error', message: messageOf(error), at: Date.now() };
        })
        .finally(() => {
          state.probing = false;
        });
    }
    return await publicState();
  }

  async function guarded(work) {
    if (state.busy) throw new ActionError('busy', '另一个同步操作正在进行，请稍候', 409);
    state.busy = true;
    try {
      return await work();
    } finally {
      state.busy = false;
    }
  }

  async function runAction(action, payload) {
    switch (action) {
      case 'set-key': {
        let label;
        try {
          label = await updateKey(payload?.key);
        } catch (error) {
          throw new ActionError('invalid-key', messageOf(error), 400);
        }
        const settings = await readSettings();
        history(settings, { kind: 'key', ok: true, message: `同步密钥已设置，同步组 ${label}` });
        await saveSettings(settings);
        return { state: await publicState() };
      }
      case 'clear-key': {
        const settings = await readSettings();
        delete settings.master;
        settings.last = {};
        state.pending = null;
        state.relay = { state: 'unknown', message: '', at: 0 };
        history(settings, { kind: 'key', ok: true, message: '已清除本机同步密钥' });
        await saveSettings(settings);
        return { state: await publicState() };
      }
      case 'save-relay': {
        const url = normalizeRelayUrl(payload?.url);
        const settings = await readSettings();
        settings.relay = { url };
        await saveSettings(settings);
        state.relay = { state: 'unknown', message: '', at: 0 };
        return { state: await publicState() };
      }
      case 'clear-relay': {
        const settings = await readSettings();
        settings.relay = { url: '' };
        await saveSettings(settings);
        state.relay = { state: 'unknown', message: '', at: 0 };
        return { state: await publicState() };
      }
      case 'test-relay': {
        const settings = await readSettings();
        const url = normalizeRelayUrl(payload?.url ?? settings.relay?.url ?? '');
        try {
          const probe = await probeRelay({ url });
          state.relay = { state: 'ok', message: `${probe.latencyMs} ms`, at: Date.now() };
          return { state: await publicState(), result: { ok: true, latencyMs: probe.latencyMs } };
        } catch (error) {
          state.relay = { state: 'error', message: messageOf(error), at: Date.now() };
          throw new ActionError('relay-unreachable', messageOf(error), 502);
        }
      }
      case 'deploy-worker': {
        const settings = await readSettings();
        const deployed = await deployRelayWorker({
          token: payload?.token,
          accountId: payload?.accountId,
          source: await readWorkerSource(),
        });
        if (deployed.url) {
          settings.relay = { url: deployed.url };
          await saveSettings(settings);
          state.relay = { state: 'unknown', message: '', at: 0 };
        }
        history(settings, {
          kind: 'deploy',
          ok: Boolean(deployed.url),
          message: deployed.url ? `已部署中转 ${deployed.url}` : 'Worker 已部署，但还没有 workers.dev 地址',
        });
        await saveSettings(settings);
        return { deployed, state: await publicState() };
      }
      case 'worker-script': {
        const source = await readWorkerSource();
        return { source };
      }
      case 'set-auto': {
        const settings = await readSettings();
        settings.auto = {
          pull: payload?.pull === true,
          minutes: clampMinutes(payload?.minutes ?? settings.auto?.minutes),
        };
        await saveSettings(settings);
        syncTimer(settings);
        return { state: await publicState() };
      }
      case 'push':
        return await guarded(async () => {
          const result = await doPush();
          return { result, state: await publicState() };
        });
      case 'pull':
        return await guarded(async () => {
          await doPull();
          return { state: await publicState() };
        });
      case 'apply':
        return await guarded(async () => {
          const result = await doApply();
          return { result, state: await publicState() };
        });
      case 'discard': {
        state.pending = null;
        return { state: await publicState() };
      }
      case 'make-code': {
        const settings = await readSettings();
        const master = masterOf(settings);
        const group = groupOf(master);
        const { document, digest } = await snapshotNow();
        const envelope = sealEnvelope(master, group, document);
        const code = encodeCode(envelope);
        const settingsNow = await readSettings();
        history(settingsNow, { kind: 'code', ok: true, message: `已生成同步码（${document.bundles.length} 个插件）` });
        await saveSettings(settingsNow);
        return { code, digest, bundles: document.bundles.length, state: await publicState() };
      }
      case 'import-code': {
        const code = typeof payload?.code === 'string' ? payload.code : '';
        if (code.trim() === '') throw new ActionError('empty-code', '请粘贴同步码', 400);
        try {
          await doImportCode(code);
        } catch (error) {
          if (error instanceof ActionError) throw error;
          throw new ActionError('bad-code', messageOf(error), 400);
        }
        return { state: await publicState() };
      }
      case 'clear-history': {
        const settings = await readSettings();
        settings.history = [];
        await saveSettings(settings);
        return { state: await publicState() };
      }
      case 'refresh':
        return { state: await publicState() };
      case 'reset-device-name': {
        const settings = await readSettings();
        const name = typeof payload?.name === 'string' ? payload.name.trim().slice(0, 60) : '';
        settings.device = { ...settingsDevice(), name: name === '' ? safeHostname() : name };
        await saveSettings(settings);
        return { state: await publicState() };
      }
      default:
        throw new ActionError('unknown-action', `未知操作：${String(action)}`);
    }
  }

  function ownerOnly(peer, res) {
    // WebServer admits the request before calling the handler; this is a
    // defense-in-depth check for direct handler invocation and future routes.
    if (peer?.principal?.kind === 'owner') return true;
    sendJson(res, peer === undefined ? 401 : 403, failure('forbidden', '仅限本机所有者访问'));
    return false;
  }

  async function handleState(req, res, peer) {
    if (!ownerOnly(peer, res)) return;
    if (req.method !== 'GET') {
      sendJson(res, 405, failure('method-not-allowed', '仅支持 GET'));
      return;
    }
    try {
      sendJson(res, 200, await doState());
    } catch (error) {
      logWarn(ctx, '读取状态失败', error);
      const known = error instanceof ActionError ? error : undefined;
      sendJson(res, known?.status ?? 500, failure(known?.code ?? 'state-failed', messageOf(error)));
    }
  }

  async function handleAction(req, res, peer) {
    if (!ownerOnly(peer, res)) return;
    if (req.method !== 'POST') {
      sendJson(res, 405, failure('method-not-allowed', '仅支持 POST'));
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      const known = error instanceof ActionError ? error : undefined;
      sendJson(res, known?.status ?? 400, failure(known?.code ?? 'bad-request', messageOf(error)));
      return;
    }
    const action = typeof body?.action === 'string' ? body.action : '';
    try {
      const result = await runAction(action, body);
      sendJson(res, 200, { ok: true, action, ...result });
    } catch (error) {
      const known = error instanceof ActionError ? error : undefined;
      if (known === undefined) logWarn(ctx, `操作 ${action} 失败`, error);
      sendJson(res, known?.status ?? 500, failure(known?.code ?? 'action-failed', messageOf(error)));
    }
  }

  let timer;
  function syncTimer(settings) {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
    if (settings?.auto?.pull !== true || !settings.relay?.url || !settings.master) return;
    const minutes = clampMinutes(settings.auto.minutes);
    timer = setInterval(() => {
      void (async () => {
        if (state.busy) return;
        try {
          await guarded(async () => {
            const current = await readSettings();
            if (!current.relay?.url || !current.master) return;
            try {
              await doPull();
            } catch (error) {
              if (!(error instanceof ActionError) || error.code !== 'empty') throw error;
              return;
            }
            // Auto-sync may only apply non-install changes. Installing a
            // remote-selected package always waits for local confirmation.
            if (state.pending && canAutoApply(state.pending.plan)) await doApply();
          });
        } catch (error) {
          logWarn(ctx, '自动同步失败', error);
        }
      })();
    }, minutes * 60_000);
    timer.unref?.();
  }

  ctx.effect(() => {
    const offState = ctx.webServer.register({ kind: 'exact', path: STATE_PATH, auth: 'required', handler: handleState });
    const offAction = ctx.webServer.register({ kind: 'exact', path: ACTION_PATH, auth: 'required', handler: handleAction });
    void readSettings().then((settings) => {
      device.id = settings.device.id;
      device.name = settings.device.name;
      syncTimer(settings);
    });
    return () => {
      offState();
      offAction();
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    };
  });
}

function clampMinutes(value) {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 5;
  return Math.min(1440, Math.max(1, number));
}

function formatBytes(value) {
  const bytes = Number(value) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
