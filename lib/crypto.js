/**
 * Key derivation and envelope encryption for DSH plugin sync.
 *
 * One human passphrase ("sync key") is stretched with PBKDF2-SHA256 into a
 * 32-byte master. Everything else is derived from that master with HMAC:
 *
 *   group  — public-ish synchronization group id (safe to show and to log)
 *   auth   — bearer token the relay stores as a hash; never travels in a URL
 *   enc    — AES-256-GCM key for snapshot payloads
 *
 * The passphrase itself never leaves the device: only the derived master is
 * persisted, in the local DSH credential store.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, pbkdf2, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';

const pbkdf2Async = promisify(pbkdf2);

export const PROTOCOL_VERSION = 1;
export const KEY_VERSION = 1;
export const ITERATIONS = 210_000;
const SALT = 'dsh-PreSS:v1';
const AAD_PREFIX = 'dsh-PreSS:v1:';
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
const CODE_PREFIX = 'DSHSYNC1:';
const MIN_PASSPHRASE = 8;
const MAX_DECOMPRESSED_BYTES = 2 * 1024 * 1024;

/** Normalize a human passphrase so the same words type into the same key. */
export function normalizePassphrase(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Throw a localized message when the passphrase is too weak to be a key. */
export function assertPassphrase(value) {
  const passphrase = normalizePassphrase(value);
  if (passphrase.length < MIN_PASSPHRASE) {
    throw new Error(`同步密钥至少需要 ${MIN_PASSPHRASE} 个字符`);
  }
  return passphrase;
}

export async function deriveMaster(passphrase) {
  const normalized = normalizePassphrase(passphrase);
  const salt = Buffer.from(SALT, 'utf8');
  const key = await pbkdf2Async(normalized, salt, ITERATIONS, 32, 'sha256');
  return Buffer.from(key);
}

function hmac(master, label) {
  return createHmac('sha256', master).update(label).digest();
}

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

function fromBase64url(value) {
  return Buffer.from(String(value), 'base64url');
}

function base32(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** Stable synchronization group id: two devices with the same key agree. */
export function groupOf(master) {
  return base32(hmac(master, 'group')).slice(0, 26);
}

/** Bearer token for the relay; the relay only ever stores its SHA-256 hash. */
export function authOf(master) {
  return base64url(hmac(master, 'relay-auth'));
}

/** Short human-readable group label, e.g. `k7m2q-4xwpa`. */
export function groupLabel(group) {
  const value = String(group ?? '');
  return `${value.slice(0, 5)}-${value.slice(5, 10)}`;
}

export function hashOf(value) {
  return createHash('sha256').update(value).digest('hex');
}

/** Encrypt one JSON document into a compact base64url token. */
export function sealPayload(master, group, document) {
  const plaintext = gzipSync(Buffer.from(JSON.stringify(document), 'utf8'));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', hmac(master, 'enc'), iv);
  cipher.setAAD(Buffer.from(`${AAD_PREFIX}${group}`, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return base64url(Buffer.concat([iv, tag, ciphertext]));
}

/** Decrypt a payload produced by {@link sealPayload}; throws when tampered. */
export function openPayload(master, group, payload) {
  let raw;
  try {
    raw = fromBase64url(payload);
  } catch {
    throw new Error('同步数据不是有效的 base64url');
  }
  if (raw.length < 12 + 16 + 1) throw new Error('同步数据不完整');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  try {
    const decipher = createDecipheriv('aes-256-gcm', hmac(master, 'enc'), iv);
    decipher.setAAD(Buffer.from(`${AAD_PREFIX}${group}`, 'utf8'));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(gunzipSync(plaintext, { maxOutputLength: MAX_DECOMPRESSED_BYTES }).toString('utf8'));
  } catch {
    throw new Error('无法解密同步数据：同步密钥不匹配，或数据已损坏');
  }
}

/** Envelope shared by the relay body and the manual sync code. */
export function sealEnvelope(master, group, document) {
  return {
    v: PROTOCOL_VERSION,
    group,
    payload: sealPayload(master, group, document),
  };
}

export function openEnvelope(master, envelope) {
  if (envelope === null || typeof envelope !== 'object') throw new Error('同步数据格式不正确');
  if (envelope.v !== PROTOCOL_VERSION) throw new Error(`不支持的同步协议版本：${String(envelope.v)}`);
  const group = groupOf(master);
  if (envelope.group !== group) {
    throw new Error('这段同步数据属于另一个同步组：请使用生成它的同步密钥');
  }
  return openPayload(master, group, envelope.payload);
}

/** Manual transfer code: `DSHSYNC1:` + base64url(JSON envelope). */
export function encodeCode(envelope) {
  return `${CODE_PREFIX}${base64url(Buffer.from(JSON.stringify(envelope), 'utf8'))}`;
}

export function decodeCode(code) {
  const text = String(code ?? '').replace(/\s+/g, '');
  const at = text.indexOf(CODE_PREFIX);
  if (at === -1) throw new Error('这不是一段 DSH 插件同步码（应以 DSHSYNC1: 开头）');
  const body = text.slice(at + CODE_PREFIX.length);
  let parsed;
  try {
    parsed = JSON.parse(fromBase64url(body).toString('utf8'));
  } catch {
    throw new Error('同步码已损坏，请重新复制完整的一段');
  }
  return parsed;
}
