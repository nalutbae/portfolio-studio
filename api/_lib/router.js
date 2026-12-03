// /api 라우터 — Vercel 함수(api/index.js)와 로컬 개발 서버(scripts/serve.mjs)가 같은 코드를 씁니다.
//
//   GET    /api/auth/me                          현재 로그인 사용자 · 사용 가능한 로그인 방식
//   GET    /api/auth/kakao?return=#/...           카카오 로그인 시작 (카카오 동의 화면으로 이동)
//   GET    /api/auth/kakao/callback               카카오 → 인가 코드 → 세션 쿠키
//   POST   /api/auth/logout                       로그아웃
//   POST   /api/auth/dev                          개발용 로그인 (로컬 개발 서버에서만)
//   DELETE /api/account                           회원 탈퇴 (계정의 모든 데이터 삭제)
//   GET    /api/docs                              내 문서 목록 (메타)
//   GET    /api/docs/:id · PUT · DELETE           문서 읽기 / 저장(rev 충돌 검사) / 삭제
//   GET    /api/docs/:id/versions · POST          버전 기록 목록 / 지금 상태를 버전으로 저장
//   GET    /api/docs/:id/versions/:vid            버전 내용
//   POST   /api/docs/:id/versions/:vid/restore    버전으로 복원
//   GET    /api/templates · PUT/DELETE /:id       내 템플릿
//   POST   /api/assets/check                      올라가 있지 않은 이미지 해시 찾기
//   GET    /api/assets/:hash · PUT                이미지(data URL) 읽기 / 올리기 (SHA-256 내용 주소)
import { createHash, randomBytes } from 'node:crypto';
import { HttpError, isHttps, publicOrigin, readJSON, readText, redirect, respond } from './http.js';
import { db, storageConfigured } from './db.js';
import * as session from './session.js';
import * as kakao from './kakao.js';

export const LIMITS = {
  docs: 100,              // 계정당 문서 수
  templates: 50,          // 계정당 내 템플릿 수
  versions: 30,           // 문서당 버전 기록 수
  docBytes: 1_500_000,    // 문서 JSON (이미지는 따로 올라가므로 보통 수십 KB)
  templateBytes: 600_000, // 템플릿 JSON
  assetBytes: 4_000_000,  // 이미지 하나 (Vercel 함수 요청 한도 4.5MB 안쪽)
  checkHashes: 300,
};
export const SNAPSHOT_EVERY = 10 * 60 * 1000; // 마지막 버전 기록 후 10분이 지나 저장하면 직전 상태를 자동 기록

const RE = { id: /^[A-Za-z0-9_-]{1,64}$/, hash: /^[a-f0-9]{64}$/, vid: /^[a-z0-9]{6,40}$/, dataURL: /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+=*$/i };

const K = {
  user: (uid) => `ps:user:${uid}`,
  docs: (uid) => `ps:u:${uid}:docs`,               // HASH  id → 메타 JSON
  doc: (uid, id) => `ps:u:${uid}:doc:${id}`,        // STRING 문서 JSON
  vers: (uid, id) => `ps:u:${uid}:vers:${id}`,      // LIST  버전 메타 JSON (최신이 앞)
  ver: (uid, id, vid) => `ps:u:${uid}:ver:${id}:${vid}`, // STRING 버전 내용 JSON
  tpls: (uid) => `ps:u:${uid}:tpls`,               // HASH  id → 템플릿 JSON
  asset: (uid, hash) => `ps:u:${uid}:a:${hash}`,    // STRING 이미지 data URL
  all: (uid) => `ps:u:${uid}:*`,
};

const ROUTES = [
  ['GET', 'auth/me', authMe, false],
  ['GET', 'auth/kakao', kakaoStart, false],
  ['GET', 'auth/kakao/callback', kakaoCallback, false],
  ['POST', 'auth/logout', logout, false],
  ['POST', 'auth/dev', devLogin, false],
  ['DELETE', 'account', deleteAccount],
  ['GET', 'docs', listDocs],
  ['GET', 'docs/:id', getDoc],
  ['PUT', 'docs/:id', putDoc],
  ['DELETE', 'docs/:id', deleteDoc],
  ['GET', 'docs/:id/versions', listVersions],
  ['POST', 'docs/:id/versions', createVersion],
  ['GET', 'docs/:id/versions/:vid', getVersion],
  ['POST', 'docs/:id/versions/:vid/restore', restoreVersion],
  ['GET', 'templates', listTemplates],
  ['PUT', 'templates/:id', putTemplate],
  ['DELETE', 'templates/:id', deleteTemplate],
  ['POST', 'assets/check', checkAssets],
  ['GET', 'assets/:hash', getAsset],
  ['PUT', 'assets/:hash', putAsset],
].map(([method, pattern, fn, auth = true]) => ({ method, parts: pattern.split('/'), fn, auth }));

/** Web Request → Response */
export async function handle(request) {
  try {
    const url = new URL(request.url);
    const segs = apiPath(url);
    const allowed = [];
    for (const r of ROUTES) {
      const params = match(r.parts, segs);
      if (!params) continue;
      const method = request.method === 'HEAD' ? 'GET' : request.method;
      if (r.method !== method) { allowed.push(r.method); continue; }
      if (method !== 'GET') checkSameOrigin(request, url);
      const ctx = { request, url, params };
      if (r.auth) ctx.user = await requireUser(request);
      return await r.fn(ctx);
    }
    if (allowed.length) return respond({ error: '허용되지 않는 메서드입니다.' }, { status: 405, headers: { Allow: allowed.join(', ') } });
    return respond({ error: '없는 API입니다.' }, { status: 404 });
  } catch (e) {
    if (e instanceof HttpError) return respond({ error: e.message, code: e.code, ...e.data }, { status: e.status, cookies: e.cookies });
    console.error('[api]', e);
    return respond({ error: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
  }
}

function apiPath(url) {
  // vercel.json 의 rewrite(/api/:path+ → /api)로 들어오면 경로가 __path 로 전달될 수 있음
  let path = url.pathname;
  if (!/^\/api\/./.test(path) && url.searchParams.has('__path')) path = `/api/${url.searchParams.get('__path')}`;
  return path.replace(/^\/api\/?/, '').replace(/\/+$/, '').split('/');
}

function match(parts, segs) {
  if (parts.length !== segs.length) return null;
  const params = {};
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith(':')) {
      try { params[parts[i].slice(1)] = decodeURIComponent(segs[i]); } catch { return null; }
    } else if (parts[i] !== segs[i]) return null;
  }
  return params;
}

/** 쓰기 요청은 같은 사이트의 앱에서만 (CSRF 방지: 사용자 정의 헤더 + Origin 확인) */
function checkSameOrigin(request, url) {
  if (request.headers.get('x-requested-with') !== 'portfolio-studio') throw new HttpError(403, '잘못된 요청입니다.', { code: 'csrf' });
  const origin = request.headers.get('origin');
  if (!origin) return;
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() ?? request.headers.get('host') ?? url.host;
  let ok = false;
  try { ok = new URL(origin).host === host; } catch { /* ok=false */ }
  if (!ok) throw new HttpError(403, '다른 사이트에서 보낸 요청은 처리하지 않습니다.', { code: 'csrf' });
}

// ───────────────────────────── 세션 · 사용자 ─────────────────────────────
const DAY = 86_400_000;
const parse = (s) => { if (typeof s !== 'string') return null; try { return JSON.parse(s); } catch { return null; } };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const devLoginEnabled = () => session.isLocalDev();
const loginReady = () => storageConfigured() && session.secretConfigured();
const publicUser = (u) => ({ id: u.id, provider: u.provider, nickname: u.nickname, image: u.image });

function sessionCookie(request, uid) {
  const now = Date.now();
  const value = session.seal({ typ: 's', uid, iat: now, exp: now + session.SESSION_DAYS * DAY });
  return session.cookie(session.SESSION_COOKIE, value, { maxAge: session.SESSION_DAYS * 86_400, secure: isHttps(request) });
}
const clearCookie = (request, name, path = '/') => session.cookie(name, '', { maxAge: 0, path, secure: isHttps(request) });

function sessionOf(request) {
  const token = session.parseCookies(request.headers.get('cookie'))[session.SESSION_COOKIE];
  return token ? session.unseal(token, 's') : null;
}

async function loadUser(uid) {
  return parse(await db.cmd('GET', K.user(uid)));
}

async function requireUser(request) {
  const p = sessionOf(request);
  const user = p && (await loadUser(p.uid));
  if (!user) throw new HttpError(401, '로그인이 필요합니다.', { code: 'auth', cookies: [clearCookie(request, session.SESSION_COOKIE)] });
  return user;
}

async function upsertUser({ provider, providerId, nickname, image }) {
  const id = `${provider === 'kakao' ? 'k' : provider}-${providerId}`;
  const prev = await loadUser(id);
  const now = Date.now();
  const user = {
    ...(prev ?? { id, provider, providerId, createdAt: now }),
    nickname: clip(nickname, 40) || prev?.nickname || '사용자',
    image: /^https:\/\//.test(image ?? '') ? clip(image, 500) : '',
    lastLoginAt: now,
  };
  await db.cmd('SET', K.user(id), JSON.stringify(user));
  return user;
}

async function authMe({ request }) {
  const providers = { kakao: kakao.configured() && loginReady(), dev: devLoginEnabled() };
  const p = sessionOf(request);
  const cookies = [];
  let user = null;
  if (p) {
    user = await loadUser(p.uid);
    if (!user) cookies.push(clearCookie(request, session.SESSION_COOKIE));
    else if (p.exp - Date.now() < (session.SESSION_DAYS / 2) * DAY) cookies.push(sessionCookie(request, user.id)); // 자주 쓰면 자동 연장
  }
  return respond({ user: user && publicUser(user), providers }, { cookies });
}

/** 로그인 후 돌아갈 화면 — 앱 안의 문서 · 템플릿 화면만 허용 (오픈 리다이렉트 방지) */
function safeReturn(r) {
  return typeof r === 'string' && /^#\/((doc|template)\/[A-Za-z0-9_-]{1,64})?$/.test(r) ? r : '#/';
}
const withQuery = (ret, query) => `/${ret}${ret.includes('?') ? '&' : '?'}${query}`;

async function kakaoStart({ request, url }) {
  if (!kakao.configured() || !loginReady()) return redirect('/#/?login_error=config');
  const state = session.randomToken();
  const ret = safeReturn(url.searchParams.get('return'));
  const value = session.seal({ typ: 'o', state, ret, exp: Date.now() + 10 * 60 * 1000 });
  const stateCookie = session.cookie(session.OAUTH_COOKIE, value, { maxAge: 600, path: '/api/auth', secure: isHttps(request) });
  return redirect(kakao.authorizeURL({ redirectUri: kakao.redirectURI(publicOrigin(request)), state }), [stateCookie]);
}

async function kakaoCallback({ request, url }) {
  const cookies = [clearCookie(request, session.OAUTH_COOKIE, '/api/auth')];
  const q = url.searchParams;
  const st = session.unseal(session.parseCookies(request.headers.get('cookie'))[session.OAUTH_COOKIE], 'o');
  if (!st || !q.get('state') || q.get('state') !== st.state) return redirect('/#/?login_error=state', cookies);
  const ret = safeReturn(st.ret);
  if (q.get('error')) return redirect(withQuery(ret, `login_error=${q.get('error') === 'access_denied' ? 'cancelled' : 'kakao'}`), cookies);
  if (!q.get('code')) return redirect(withQuery(ret, 'login_error=kakao'), cookies);
  try {
    const token = await kakao.exchangeCode({ code: q.get('code'), redirectUri: kakao.redirectURI(publicOrigin(request)) });
    const profile = await kakao.fetchProfile(token);
    const user = await upsertUser({ provider: 'kakao', providerId: profile.id, nickname: profile.nickname, image: profile.image });
    cookies.push(sessionCookie(request, user.id));
    return redirect(withQuery(ret, 'login=1'), cookies);
  } catch (e) {
    console.error('[kakao login]', e);
    return redirect(withQuery(ret, `login_error=${e instanceof HttpError && e.code === 'config' ? 'config' : 'kakao'}`), cookies);
  }
}

async function logout({ request }) {
  return respond({ ok: true }, { cookies: [clearCookie(request, session.SESSION_COOKIE)] });
}

async function devLogin({ request }) {
  if (!devLoginEnabled()) throw new HttpError(404, '없는 API입니다.');
  const body = await readJSON(request, 10_000);
  const nickname = clip(body?.name, 40) || '테스트 사용자';
  const providerId = createHash('sha256').update(nickname).digest('hex').slice(0, 12);
  const user = await upsertUser({ provider: 'dev', providerId, nickname, image: '' });
  return respond({ user: publicUser(user) }, { cookies: [sessionCookie(request, user.id)] });
}

async function deleteAccount({ request, user }) {
  const keys = [];
  let cursor = '0';
  do {
    const [next, batch] = await db.cmd('SCAN', cursor, 'MATCH', K.all(user.id), 'COUNT', 1000);
    keys.push(...batch);
    cursor = String(next);
  } while (cursor !== '0');
  for (let i = 0; i < keys.length; i += 500) await db.cmd('DEL', ...keys.slice(i, i + 500));
  await db.cmd('DEL', K.user(user.id));
  if (user.provider === 'kakao') await kakao.unlink(user.providerId).catch((e) => console.error('[kakao unlink]', e));
  return respond({ ok: true, deleted: keys.length }, { cookies: [clearCookie(request, session.SESSION_COOKIE)] });
}

// ───────────────────────────── 문서 ─────────────────────────────
function checkId(id) {
  if (!RE.id.test(id ?? '')) throw new HttpError(400, '잘못된 ID입니다.');
  return id;
}

function cleanDoc(input, id, prev, now) {
  if (!input || typeof input !== 'object') throw new HttpError(400, '문서 형식이 올바르지 않습니다.');
  if (!input.data || typeof input.data !== 'object' || Array.isArray(input.data)) throw new HttpError(400, '문서 내용(data)이 없습니다.');
  const createdAt = Number.isFinite(input.createdAt) ? input.createdAt : (prev?.createdAt ?? now);
  return {
    id,
    name: clip(input.name, 200) || '이름 없는 문서',
    template: clip(input.template, 80),
    schema: clip(input.schema, 120) || 'portfolio@1',
    data: input.data,
    createdAt,
    updatedAt: now,
  };
}

const docMeta = (doc, rev, snapAt) => ({
  id: doc.id, name: doc.name, template: doc.template, schema: doc.schema,
  person: clip(typeof doc.data?.name === 'string' ? doc.data.name : '', 40),
  createdAt: doc.createdAt, updatedAt: doc.updatedAt, rev, snapAt,
});

async function listDocs({ user }) {
  const flat = await db.cmd('HGETALL', K.docs(user.id));
  const docs = [];
  for (let i = 1; i < flat.length; i += 2) { const m = parse(flat[i]); if (m) docs.push(m); }
  docs.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return respond({ docs });
}

async function getDoc({ user, params }) {
  const id = checkId(params.id);
  const [raw, metaRaw] = await db.pipe([['GET', K.doc(user.id, id)], ['HGET', K.docs(user.id), id]]);
  const doc = parse(raw);
  if (!doc) throw new HttpError(404, '문서를 찾을 수 없습니다.', { code: 'not_found' });
  return respond({ doc: { ...doc, rev: parse(metaRaw)?.rev ?? 1 } });
}

async function putDoc({ request, user, params }) {
  const id = checkId(params.id);
  const body = await readJSON(request, LIMITS.docBytes);
  const [metaRaw, count] = await db.pipe([['HGET', K.docs(user.id), id], ['HLEN', K.docs(user.id)]]);
  const prev = parse(metaRaw);
  if (!prev && count >= LIMITS.docs) throw new HttpError(409, `문서는 계정당 최대 ${LIMITS.docs}개까지 저장할 수 있습니다.`, { code: 'limit' });
  const force = body?.force === true;
  if (prev && !force && Number(body?.baseRev ?? 0) !== prev.rev) {
    throw new HttpError(409, '다른 곳에서 먼저 수정된 문서입니다.', { code: 'conflict', data: { current: prev } });
  }
  const now = Date.now();
  const doc = cleanDoc(body?.doc, id, prev, now);
  let snapAt = prev?.snapAt ?? now;
  // 직전 상태를 버전 기록으로: 덮어쓰기 · 또는 마지막 기록 후 일정 시간이 지난 첫 저장
  if (prev && (force || now - (prev.snapAt ?? 0) >= SNAPSHOT_EVERY)) {
    const before = parse(await db.cmd('GET', K.doc(user.id, id)));
    if (before) await addVersion(user.id, id, before, { auto: true, label: force ? '덮어쓰기 전 자동 저장' : '', at: prev.updatedAt });
    snapAt = now;
  }
  const meta = docMeta(doc, (prev?.rev ?? 0) + 1, snapAt);
  await db.tx([['SET', K.doc(user.id, id), JSON.stringify(doc)], ['HSET', K.docs(user.id), id, JSON.stringify(meta)]]);
  return respond({ meta });
}

async function deleteDoc({ user, params }) {
  const id = checkId(params.id);
  const vers = (await db.cmd('LRANGE', K.vers(user.id, id), 0, -1)).map(parse).filter(Boolean);
  await db.tx([
    ['DEL', K.doc(user.id, id), K.vers(user.id, id), ...vers.map((v) => K.ver(user.id, id, v.vid))],
    ['HDEL', K.docs(user.id), id],
  ]);
  return respond({ ok: true });
}

// ───────────────────────────── 버전 기록 ─────────────────────────────
async function addVersion(uid, id, doc, { label = '', auto = false, at } = {}) {
  const now = Date.now();
  const vid = `${now.toString(36)}${randomBytes(4).toString('hex')}`;
  const meta = { vid, at: at ?? doc.updatedAt ?? now, savedAt: now, label: clip(label, 60), auto, name: doc.name, template: doc.template };
  const content = { name: doc.name, template: doc.template, schema: doc.schema, data: doc.data };
  await db.tx([['LPUSH', K.vers(uid, id), JSON.stringify(meta)], ['SET', K.ver(uid, id, vid), JSON.stringify(content)]]);
  // 한도를 넘으면 오래된 자동 기록부터 지움 (직접 저장한 버전은 최대한 남김)
  const all = await db.cmd('LRANGE', K.vers(uid, id), 0, -1);
  const excess = all.length - LIMITS.versions;
  if (excess > 0) {
    const oldestFirst = all.map((raw, i) => ({ raw, v: parse(raw), i })).reverse();
    const victims = [...oldestFirst.filter((x) => x.v?.auto !== false), ...oldestFirst.filter((x) => x.v?.auto === false)].slice(0, excess);
    await db.tx(victims.flatMap((x) => [['LREM', K.vers(uid, id), 1, x.raw], ...(x.v ? [['DEL', K.ver(uid, id, x.v.vid)]] : [])]));
  }
  return meta;
}

async function listVersions({ user, params }) {
  const id = checkId(params.id);
  const versions = (await db.cmd('LRANGE', K.vers(user.id, id), 0, -1)).map(parse).filter(Boolean);
  return respond({ versions });
}

async function createVersion({ request, user, params }) {
  const id = checkId(params.id);
  const body = await readJSON(request, 10_000);
  const doc = parse(await db.cmd('GET', K.doc(user.id, id)));
  if (!doc) throw new HttpError(404, '문서를 찾을 수 없습니다.', { code: 'not_found' });
  const version = await addVersion(user.id, id, doc, { label: body?.label, auto: false });
  return respond({ version });
}

function checkVid(vid) {
  if (!RE.vid.test(vid ?? '')) throw new HttpError(400, '잘못된 버전 ID입니다.');
  return vid;
}

async function getVersion({ user, params }) {
  const id = checkId(params.id);
  const vid = checkVid(params.vid);
  const content = parse(await db.cmd('GET', K.ver(user.id, id, vid)));
  if (!content) throw new HttpError(404, '버전을 찾을 수 없습니다.', { code: 'not_found' });
  return respond({ version: { vid, ...content } });
}

async function restoreVersion({ user, params }) {
  const id = checkId(params.id);
  const vid = checkVid(params.vid);
  const [verRaw, docRaw, metaRaw] = await db.pipe([['GET', K.ver(user.id, id, vid)], ['GET', K.doc(user.id, id)], ['HGET', K.docs(user.id), id]]);
  const ver = parse(verRaw);
  const cur = parse(docRaw);
  const prev = parse(metaRaw);
  if (!ver || !cur || !prev) throw new HttpError(404, '버전을 찾을 수 없습니다.', { code: 'not_found' });
  await addVersion(user.id, id, cur, { auto: true, label: '복원 전 자동 저장', at: prev.updatedAt });
  const now = Date.now();
  // 이름은 지금 것을 유지하고, 내용 · 디자인(템플릿)을 그 버전으로 되돌립니다
  const doc = { ...cur, template: ver.template || cur.template, schema: ver.schema || cur.schema, data: ver.data, updatedAt: now };
  const meta = docMeta(doc, prev.rev + 1, now);
  await db.tx([['SET', K.doc(user.id, id), JSON.stringify(doc)], ['HSET', K.docs(user.id), id, JSON.stringify(meta)]]);
  return respond({ doc: { ...doc, rev: meta.rev }, meta });
}

// ───────────────────────────── 내 템플릿 ─────────────────────────────
const TEMPLATE_KEYS = ['name', 'description', 'author', 'version', 'tags', 'schema', 'accent', 'layout', 'fields', 'html', 'origin', 'createdAt'];

async function listTemplates({ user }) {
  const flat = await db.cmd('HGETALL', K.tpls(user.id));
  const templates = [];
  for (let i = 1; i < flat.length; i += 2) { const t = parse(flat[i]); if (t) templates.push(t); }
  templates.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return respond({ templates });
}

async function putTemplate({ request, user, params }) {
  const id = checkId(params.id);
  const body = await readJSON(request, LIMITS.templateBytes);
  const t = body?.template;
  if (!t || typeof t !== 'object' || typeof t.html !== 'string' || !clip(t.name, 200)) throw new HttpError(400, '템플릿 형식이 올바르지 않습니다.');
  if (t.fields !== undefined && !Array.isArray(t.fields)) throw new HttpError(400, '템플릿 필드(fields)는 배열이어야 합니다.');
  const [exists, count] = await db.pipe([['HGET', K.tpls(user.id), id], ['HLEN', K.tpls(user.id)]]);
  if (!exists && count >= LIMITS.templates) throw new HttpError(409, `내 템플릿은 계정당 최대 ${LIMITS.templates}개까지 저장할 수 있습니다.`, { code: 'limit' });
  const template = Object.fromEntries(TEMPLATE_KEYS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));
  Object.assign(template, { id, name: clip(t.name, 200), updatedAt: Date.now() });
  template.createdAt ??= template.updatedAt;
  await db.cmd('HSET', K.tpls(user.id), id, JSON.stringify(template));
  return respond({ template });
}

async function deleteTemplate({ user, params }) {
  const id = checkId(params.id);
  await db.cmd('HDEL', K.tpls(user.id), id);
  return respond({ ok: true });
}

// ───────────────────────────── 이미지 (내용 주소 저장) ─────────────────────────────
// 문서 안의 이미지(data URL)는 SHA-256 해시로 따로 저장해 문서 JSON을 작게 유지하고,
// 같은 이미지는 문서 · 버전 기록이 여러 개여도 한 번만 저장됩니다.
function checkHash(hash) {
  if (!RE.hash.test(hash ?? '')) throw new HttpError(400, '잘못된 이미지 ID입니다.');
  return hash;
}

async function checkAssets({ request, user }) {
  const body = await readJSON(request, 40_000);
  const hashes = Array.isArray(body?.hashes) ? [...new Set(body.hashes)] : null;
  if (!hashes || hashes.length > LIMITS.checkHashes) throw new HttpError(400, '잘못된 요청입니다.');
  hashes.forEach(checkHash);
  if (!hashes.length) return respond({ missing: [] });
  const found = await db.pipe(hashes.map((h) => ['EXISTS', K.asset(user.id, h)]));
  return respond({ missing: hashes.filter((_, i) => !found[i]) });
}

async function putAsset({ request, user, params }) {
  const hash = checkHash(params.hash);
  const text = await readText(request, LIMITS.assetBytes);
  if (!RE.dataURL.test(text)) throw new HttpError(400, '이미지(data URL) 형식이 아닙니다.');
  if (createHash('sha256').update(text).digest('hex') !== hash) throw new HttpError(400, '이미지 내용과 ID가 맞지 않습니다.');
  await db.cmd('SET', K.asset(user.id, hash), text);
  return respond({ ok: true });
}

async function getAsset({ user, params }) {
  const hash = checkHash(params.hash);
  const text = await db.cmd('GET', K.asset(user.id, hash));
  if (text == null) throw new HttpError(404, '이미지를 찾을 수 없습니다.', { code: 'not_found' });
  // 내용이 바뀌지 않는 주소라 브라우저에 오래 캐시해도 안전 (private: 공유 캐시 금지)
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, max-age=31536000, immutable' } });
}
