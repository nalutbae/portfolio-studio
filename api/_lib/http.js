// 응답 · 요청 본문 · 출처 계산 헬퍼 (Web 표준 Request/Response)

export class HttpError extends Error {
  /** @param {number} status @param {string} message @param {{code?: string, data?: object, cookies?: string[]}} [extra] */
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = extra.code;
    this.data = extra.data;
    this.cookies = extra.cookies;
  }
}

/** JSON 응답. cookies: Set-Cookie 문자열 배열 */
export function respond(body, { status = 200, headers = {}, cookies = [] } = {}) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  for (const c of cookies ?? []) h.append('Set-Cookie', c);
  return new Response(body == null ? null : JSON.stringify(body), { status, headers: h });
}

export function redirect(location, cookies = []) {
  const h = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers: h });
}

/** 본문을 문자열로 (바이트 한도 초과 시 413) */
export async function readText(request, limit) {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > limit) throw tooLarge(limit);
  const text = await request.text();
  if (Buffer.byteLength(text) > limit) throw tooLarge(limit);
  return text;
}

export async function readJSON(request, limit) {
  const text = await readText(request, limit);
  try { return JSON.parse(text || 'null'); } catch { throw new HttpError(400, '요청 본문이 올바른 JSON이 아닙니다.'); }
}

const tooLarge = (limit) => new HttpError(413, `요청이 너무 큽니다 (최대 ${(limit / 1_000_000).toFixed(1)}MB).`, { code: 'too_large' });

const first = (v) => v?.split(',')[0].trim() || null;

/** 브라우저가 보는 주소의 origin (프록시 뒤에서도) */
export function publicOrigin(request) {
  const url = new URL(request.url);
  const proto = first(request.headers.get('x-forwarded-proto')) ?? url.protocol.replace(':', '');
  const host = first(request.headers.get('x-forwarded-host')) ?? request.headers.get('host') ?? url.host;
  return `${proto}://${host}`;
}

export const isHttps = (request) => publicOrigin(request).startsWith('https:');
