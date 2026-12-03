// 서명된 쿠키 세션 — 서버에 세션 저장 없이 HMAC-SHA256으로 위조를 막습니다.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError } from './http.js';

export const SESSION_COOKIE = 'ps_session';
export const OAUTH_COOKIE = 'ps_oauth';
export const SESSION_DAYS = 30;

export const isLocalDev = () => process.env.PS_LOCAL_DEV === '1' && !process.env.VERCEL;
const DEV_SECRET = 'portfolio-studio-local-development-secret--never-use-in-production';

export const secretConfigured = () => (process.env.SESSION_SECRET ?? '').length >= 32 || isLocalDev();

function secret() {
  const s = process.env.SESSION_SECRET ?? '';
  if (s.length >= 32) return s;
  if (isLocalDev()) return DEV_SECRET;
  throw new HttpError(503, '서버 설정 오류: SESSION_SECRET 환경 변수(32자 이상)가 없습니다.', { code: 'config' });
}

const mac = (body) => createHmac('sha256', secret()).update(body).digest();

/** 객체 → "본문.서명" 토큰 */
export function seal(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${mac(body).toString('base64url')}`;
}

/** 토큰 → 객체 (서명이 틀리거나 만료되면 null) */
export function unseal(token, typ) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const got = Buffer.from(sig, 'base64url');
  const want = mac(body);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (p?.typ !== typ || typeof p.exp !== 'number' || p.exp < Date.now()) return null;
    return p;
  } catch { return null; }
}

export function parseCookies(header) {
  const out = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) {
      try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* 깨진 쿠키 무시 */ }
    }
  }
  return out;
}

export function cookie(name, value, { maxAge, path = '/', secure = false, httpOnly = true, sameSite = 'Lax' } = {}) {
  return [
    `${name}=${encodeURIComponent(value)}`, `Path=${path}`, maxAge != null ? `Max-Age=${maxAge}` : null,
    httpOnly ? 'HttpOnly' : null, secure ? 'Secure' : null, `SameSite=${sameSite}`,
  ].filter(Boolean).join('; ');
}

export const randomToken = (bytes = 18) => randomBytes(bytes).toString('base64url');
