/**
 * Optional relay transport.
 *
 * Protocol (implemented by worker.mjs and by any compatible server):
 *   GET    {relay}/health
 *   GET    {relay}/v1/snapshots/{group}   → envelope JSON or 404
 *   PUT    {relay}/v1/snapshots/{group}   → store envelope JSON
 *   DELETE {relay}/v1/snapshots/{group}
 * Every request carries `authorization: Bearer <derived token>`.
 */
import { readFile } from 'node:fs/promises';

const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4';
const SCRIPT_NAME = 'dsh-press';
const KV_TITLE = 'dsh-press';
const MAX_RELAY_RESPONSE_BYTES = 512 * 1024;
const MAX_CLOUDFLARE_RESPONSE_BYTES = 2 * 1024 * 1024;

export class RelayError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'RelayError';
    this.status = status;
    this.code = code;
  }
}

function isLoopbackHostname(hostname) {
  const host = String(hostname).toLowerCase();
  if (host === 'localhost' || host === '::1' || host === '[::1]') return true;
  const match = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return match !== null && match.slice(1).every((part) => Number(part) <= 255);
}

export function normalizeRelayUrl(input) {
  const raw = String(input ?? '').trim();
  if (raw === '') throw new Error('请填写中转地址');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('中转地址不是有效的 URL');
  }
  if (url.username !== '' || url.password !== '') {
    throw new Error('中转地址不能包含用户名或密码');
  }
  if (url.protocol === 'http:') {
    if (!isLoopbackHostname(url.hostname)) {
      throw new Error('中转地址必须使用 https://（本机回环地址除外）');
    }
  } else if (url.protocol !== 'https:') {
    throw new Error('中转地址必须以 https:// 开头（本机回环地址可用 http://）');
  }
  if (url.search !== '' || url.hash !== '') throw new Error('中转地址不能带查询参数或锚点');
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function timeoutSignal(ms) {
  try {
    return AbortSignal.timeout(ms);
  } catch {
    return undefined;
  }
}

async function readJson(response) {
  return readJsonLimited(response, MAX_RELAY_RESPONSE_BYTES);
}

async function readJsonLimited(response, maxBytes) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    try {
      await response.body?.cancel();
    } catch {
      /* the caller only needs the size refusal */
    }
    throw new RelayError('响应内容过大', 0, 'too-large');
  }
  if (!response.body) return undefined;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          /* ignore cancellation errors */
        }
        throw new RelayError('响应内容过大', 0, 'too-large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  const text = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
  if (text === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Health probe: resolves `{ ok, latencyMs }`, throws RelayError otherwise. */
export async function probeRelay({ url, fetchImpl = fetch, timeoutMs = 12_000 }) {
  const base = normalizeRelayUrl(url);
  const started = Date.now();
  let response;
  try {
    response = await fetchImpl(`${base}/health`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: timeoutSignal(timeoutMs),
    });
  } catch (error) {
    throw new RelayError(`无法连接中转：${messageOf(error)}`, 0, 'network');
  }
  const value = await readJson(response);
  if (!response.ok || value?.ok !== true) {
    throw new RelayError(`中转健康检查失败（HTTP ${response.status}）`, response.status, 'health');
  }
  return { ok: true, latencyMs: Date.now() - started, service: value.service };
}

export async function getEnvelope({ url, group, auth, fetchImpl = fetch, timeoutMs = 20_000 }) {
  const base = normalizeRelayUrl(url);
  let response;
  try {
    response = await fetchImpl(`${base}/v1/snapshots/${encodeURIComponent(group)}`, {
      method: 'GET',
      headers: { authorization: `Bearer ${auth}`, accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: timeoutSignal(timeoutMs),
    });
  } catch (error) {
    throw new RelayError(`无法连接中转：${messageOf(error)}`, 0, 'network');
  }
  if (response.status === 404) return { status: 'empty' };
  if (response.status === 401 || response.status === 403) {
    throw new RelayError('中转拒绝访问：这个同步组已被另一个同步密钥占用', response.status, 'forbidden');
  }
  const value = await readJson(response);
  if (!response.ok) {
    throw new RelayError(`读取失败（HTTP ${response.status}）`, response.status, value?.error ?? 'read');
  }
  return { status: 'ok', envelope: value };
}

export async function putEnvelope({ url, group, auth, envelope, fetchImpl = fetch, timeoutMs = 30_000 }) {
  const base = normalizeRelayUrl(url);
  const body = JSON.stringify(envelope);
  let response;
  try {
    response = await fetchImpl(`${base}/v1/snapshots/${encodeURIComponent(group)}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${auth}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body,
      redirect: 'error',
      signal: timeoutSignal(timeoutMs),
    });
  } catch (error) {
    throw new RelayError(`无法连接中转：${messageOf(error)}`, 0, 'network');
  }
  const value = await readJson(response);
  if (response.status === 401 || response.status === 403) {
    throw new RelayError('中转拒绝写入：这个同步组已被另一个同步密钥占用', response.status, 'forbidden');
  }
  if (!response.ok || value?.ok !== true) {
    throw new RelayError(`上传失败（HTTP ${response.status}）`, response.status, value?.error ?? 'write');
  }
  return { ok: true, bytes: Buffer.byteLength(body) };
}

export async function readWorkerSource() {
  return await readFile(new URL('./worker.mjs', import.meta.url), 'utf8');
}

function messageOf(error) {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return 'unknown error';
  }
}

function cfError(value, fallback) {
  const first = value?.errors?.[0];
  if (first) return `${first.message ?? 'error'}${first.code ? ` (${first.code})` : ''}`;
  return fallback;
}

async function cfCall(path, { method = 'GET', token, body, form, fetchImpl = fetch, timeoutMs = 45_000 } = {}) {
  const headers = { authorization: `Bearer ${token}`, accept: 'application/json' };
  let payload;
  if (form !== undefined) {
    payload = form;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetchImpl(`${CLOUDFLARE_API}${path}`, {
      method,
      headers,
      body: payload,
      redirect: 'error',
      signal: timeoutSignal(timeoutMs),
    });
  } catch (error) {
    throw new RelayError(`无法连接 Cloudflare API：${messageOf(error)}`, 0, 'network');
  }
  const value = await readJsonLimited(response, MAX_CLOUDFLARE_RESPONSE_BYTES);
  return { response, value };
}

/**
 * Deploy the relay Worker to Cloudflare with an API token that may create
 * Workers scripts and KV namespaces.
 */
export async function deployRelayWorker({
  token,
  accountId,
  source,
  fetchImpl = fetch,
  onStep = () => {},
  scriptName = SCRIPT_NAME,
}) {
  const steps = [];
  const step = (name, ok, message) => {
    steps.push({ name, ok, message });
    onStep(name, ok, message);
  };

  const trimmed = String(token ?? '').trim();
  if (trimmed === '') throw new RelayError('请填写 Cloudflare API Token', 0, 'token-missing');

  const verify = await cfCall('/user/tokens/verify', { token: trimmed, fetchImpl });
  if (!verify.response.ok || verify.value?.success !== true) {
    throw new RelayError(cfError(verify.value, 'Cloudflare Token 校验失败'), verify.response.status, 'token');
  }
  step('token', true, 'Token 有效');

  let account = String(accountId ?? '').trim();
  if (account === '') {
    const accounts = await cfCall('/accounts?per_page=50', { token: trimmed, fetchImpl });
    const list = Array.isArray(accounts.value?.result) ? accounts.value.result : [];
    if (list.length === 0) {
      throw new RelayError('这个 Token 看不到任何 Cloudflare 账号，请填写 Account ID', 0, 'account');
    }
    account = list[0].id;
    step('account', true, `使用账号 ${list[0].name ?? account}`);
  } else {
    step('account', true, `使用账号 ${account}`);
  }

  let namespaceId;
  const accountPath = encodeURIComponent(account);
  const namespaces = await cfCall(`/accounts/${accountPath}/storage/kv/namespaces?per_page=100`, {
    token: trimmed,
    fetchImpl,
  });
  const existing = (Array.isArray(namespaces.value?.result) ? namespaces.value.result : []).find(
    (namespace) => namespace?.title === KV_TITLE,
  );
  if (existing) {
    namespaceId = existing.id;
    step('kv', true, '复用已有 KV 命名空间');
  } else {
    const created = await cfCall(`/accounts/${accountPath}/storage/kv/namespaces`, {
      method: 'POST',
      token: trimmed,
      body: { title: KV_TITLE },
      fetchImpl,
    });
    if (!created.response.ok || created.value?.success !== true) {
      throw new RelayError(cfError(created.value, '创建 KV 命名空间失败：Token 需要 Workers KV Storage 编辑权限'), created.response.status, 'kv');
    }
    namespaceId = created.value.result?.id;
    step('kv', true, '已创建 KV 命名空间');
  }

  const metadata = {
    main_module: 'worker.mjs',
    compatibility_date: '2025-09-01',
    bindings: [{ type: 'kv_namespace', name: 'SYNC', namespace_id: namespaceId }],
  };
  const form = new FormData();
  form.set('metadata', JSON.stringify(metadata));
  form.append('worker.mjs', new Blob([source], { type: 'application/javascript+module' }), 'worker.mjs');
  const upload = await cfCall(`/accounts/${accountPath}/workers/scripts/${scriptName}`, {
    method: 'PUT',
    token: trimmed,
    form,
    fetchImpl,
    timeoutMs: 90_000,
  });
  if (!upload.response.ok || upload.value?.success !== true) {
    throw new RelayError(
      cfError(upload.value, '上传 Worker 失败：Token 需要 Workers Scripts 编辑权限'),
      upload.response.status,
      'worker',
    );
  }
  step('worker', true, 'Worker 已部署');

  let subdomain = '';
  const sub = await cfCall(`/accounts/${accountPath}/workers/subdomain`, { token: trimmed, fetchImpl });
  if (sub.response.ok && sub.value?.success === true && sub.value.result?.subdomain) {
    subdomain = sub.value.result.subdomain;
  }
  let url;
  if (subdomain !== '') {
    const enabled = await cfCall(`/accounts/${accountPath}/workers/scripts/${scriptName}/subdomain`, {
      method: 'POST',
      token: trimmed,
      body: { enabled: true },
      fetchImpl,
    });
    if (!enabled.response.ok || enabled.value?.success !== true) {
      step('subdomain', false, cfError(enabled.value, '开启 workers.dev 子域失败'));
    } else {
      url = `https://${scriptName}.${subdomain}.workers.dev`;
      step('subdomain', true, url);
    }
  } else {
    step('subdomain', false, '该账号还没有 workers.dev 子域，可在 Cloudflare 控制台 Workers 页面开通后重试');
  }

  return { ok: true, steps, accountId: account, namespaceId, scriptName, url };
}

export { SCRIPT_NAME, KV_TITLE };
