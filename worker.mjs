/**
 * dsh-PreSS relay — one Cloudflare Worker plus one KV namespace.
 *
 * It stores exactly one encrypted envelope per synchronization group and
 * never sees the sync key: the body is AES-256-GCM ciphertext produced on
 * the device. The first writer of a group pins the SHA-256 hash of its
 * bearer token, so a different key cannot read or overwrite that group.
 *
 * Bind a KV namespace as `SYNC` (variable name matters).
 */

const MAX_BYTES = 200 * 1024;
const GROUP_RE = /^\/v1\/snapshots\/([a-z0-9]{8,40})$/;

function json(value, status = 200, extra = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extra,
    },
  });
}

async function readBody(request, maxBytes) {
  if (!request.body) return '';
  const reader = request.body.getReader();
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
          /* the request is refused regardless */
        }
        return undefined;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  const totalBytes = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function bearer(request) {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : '';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/health' || url.pathname === '/') {
      return json({ ok: true, service: 'dsh-press', version: 1 });
    }

    const match = GROUP_RE.exec(url.pathname);
    if (!match) return json({ ok: false, error: 'not-found' }, 404);
    const group = match[1];
    const kv = env.SYNC;
    if (!kv) return json({ ok: false, error: 'kv-not-bound', message: 'Worker 缺少 SYNC KV 绑定' }, 500);

    const token = bearer(request);
    if (token === '') return json({ ok: false, error: 'unauthorized' }, 401);
    const tokenHash = await sha256(token);
    const claimKey = `claim:${group}`;
    const envKey = `env:${group}`;

    if (request.method === 'GET') {
      const claim = await kv.get(claimKey);
      if (claim !== null && claim !== tokenHash) return json({ ok: false, error: 'forbidden' }, 403);
      const stored = await kv.get(envKey);
      if (stored === null) return json({ ok: false, error: 'empty' }, 404);
      return new Response(stored, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    }

    if (request.method === 'PUT' || request.method === 'POST') {
      const declared = Number(request.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > MAX_BYTES) return json({ ok: false, error: 'too-large' }, 413);
      const body = await readBody(request, MAX_BYTES);
      if (body === undefined) return json({ ok: false, error: 'too-large' }, 413);
      let envelope;
      try {
        envelope = JSON.parse(body);
      } catch {
        return json({ ok: false, error: 'invalid-json' }, 400);
      }
      if (!envelope || envelope.group !== group || typeof envelope.payload !== 'string') {
        return json({ ok: false, error: 'invalid-envelope' }, 400);
      }
      const claim = await kv.get(claimKey);
      if (claim === null) {
        await kv.put(claimKey, tokenHash);
      } else if (claim !== tokenHash) {
        return json({ ok: false, error: 'forbidden' }, 403);
      }
      await kv.put(envKey, body);
      return json({ ok: true, group, at: envelope.at ?? null });
    }

    if (request.method === 'DELETE') {
      const claim = await kv.get(claimKey);
      if (claim !== null && claim !== tokenHash) return json({ ok: false, error: 'forbidden' }, 403);
      await kv.delete(envKey);
      await kv.delete(claimKey);
      return json({ ok: true, group, deleted: true });
    }

    return json({ ok: false, error: 'method-not-allowed' }, 405, { allow: 'GET, PUT, DELETE' });
  },
};
