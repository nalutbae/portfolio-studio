// /api 라우터 테스트 — 메모리 DB(로컬 개발 모드)로 로그인 · 문서 · 버전 · 이미지 · 템플릿 · 탈퇴를 검사합니다.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'VERCEL', 'PS_DEV_DB', 'SESSION_SECRET', 'KAKAO_REST_API_KEY', 'KAKAO_CLIENT_SECRET', 'KAKAO_REDIRECT_URI', 'KAKAO_ADMIN_KEY']) delete process.env[k];
process.env.PS_LOCAL_DEV = '1';

const { handle, LIMITS } = await import('../api/_lib/router.js');
const { resetMemoryDB } = await import('../api/_lib/db.js');

const ORIGIN = 'http://localhost:5173';

async function call(method, path, { body, cookie, text, headers = {}, raw = false } = {}) {
  const h = new Headers({ host: 'localhost:5173', ...headers });
  if (method !== 'GET') { h.set('x-requested-with', 'portfolio-studio'); h.set('origin', ORIGIN); }
  if (cookie) h.set('cookie', cookie);
  let payload;
  if (text !== undefined) { h.set('content-type', 'text/plain'); payload = text; }
  else if (body !== undefined) { h.set('content-type', 'application/json'); payload = JSON.stringify(body); }
  for (const [k, v] of Object.entries(headers)) if (v === null) h.delete(k);
  const res = await handle(new Request(`${ORIGIN}/api/${path}`, { method, headers: h, body: payload }));
  if (raw) return res;
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), res };
}

const cookieFrom = (res, name) => res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`));

async function login(name = '테스터') {
  const r = await call('POST', 'auth/dev', { body: { name } });
  assert.equal(r.status, 200);
  return cookieFrom(r.res, 'ps_session');
}

const doc = (over = {}) => ({ name: '내 포트폴리오', template: 'editorial-dark', schema: 'portfolio@1', data: { name: '홍길동', role: '개발자' }, ...over });

beforeEach(() => resetMemoryDB());

test('비로그인: /auth/me 는 user=null · 문서 API는 401', async () => {
  const me = await call('GET', 'auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user, null);
  assert.deepEqual(me.body.providers, { kakao: false, dev: true });
  assert.equal((await call('GET', 'docs')).status, 401);
  assert.equal((await call('GET', 'nope')).status, 404);
  assert.equal((await call('DELETE', 'docs')).status, 405);
});

test('쓰기 요청은 앱 헤더 · 같은 출처만 (CSRF)', async () => {
  const cookie = await login();
  const noHeader = await call('PUT', 'docs/d-1', { cookie, body: { doc: doc() }, headers: { 'x-requested-with': null } });
  assert.equal(noHeader.status, 403);
  const h = new Headers({ host: 'localhost:5173', origin: 'https://evil.example', 'x-requested-with': 'portfolio-studio', cookie, 'content-type': 'application/json' });
  const cross = await handle(new Request(`${ORIGIN}/api/docs/d-1`, { method: 'PUT', headers: h, body: JSON.stringify({ doc: doc() }) }));
  assert.equal(cross.status, 403);
});

test('세션 쿠키 위조 · 변조는 거부', async () => {
  const cookie = await login();
  const [name, value] = cookie.split('=');
  const [body, sig] = decodeURIComponent(value).split('.');
  const forged = Buffer.from(JSON.stringify({ typ: 's', uid: 'k-1', iat: 0, exp: Date.now() + 1e9 })).toString('base64url');
  for (const bad of [`${forged}.${sig}`, `${body}.AAAA`, 'garbage']) {
    const me = await call('GET', 'auth/me', { cookie: `${name}=${encodeURIComponent(bad)}` });
    assert.equal(me.body.user, null, bad);
  }
  const ok = await call('GET', 'auth/me', { cookie });
  assert.equal(ok.body.user.nickname, '테스터');
});

test('문서: 저장 → 목록 → 읽기 → rev 충돌 → 덮어쓰기 → 삭제', async () => {
  const cookie = await login();
  const created = await call('PUT', 'docs/d-abc', { cookie, body: { doc: doc(), baseRev: 0 } });
  assert.equal(created.status, 200);
  assert.equal(created.body.meta.rev, 1);
  assert.equal(created.body.meta.person, '홍길동');

  const list = await call('GET', 'docs', { cookie });
  assert.deepEqual(list.body.docs.map((d) => d.id), ['d-abc']);
  assert.equal(list.body.docs[0].data, undefined, '목록에는 내용 없이 메타만');

  const got = await call('GET', 'docs/d-abc', { cookie });
  assert.equal(got.body.doc.data.role, '개발자');
  assert.equal(got.body.doc.rev, 1);

  const v2 = await call('PUT', 'docs/d-abc', { cookie, body: { doc: doc({ name: '수정' }), baseRev: 1 } });
  assert.equal(v2.body.meta.rev, 2);

  const stale = await call('PUT', 'docs/d-abc', { cookie, body: { doc: doc({ name: '옛 탭' }), baseRev: 1 } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'conflict');
  assert.equal(stale.body.current.rev, 2);

  const forced = await call('PUT', 'docs/d-abc', { cookie, body: { doc: doc({ name: '옛 탭' }), baseRev: 1, force: true } });
  assert.equal(forced.body.meta.rev, 3);
  const vers = await call('GET', 'docs/d-abc/versions', { cookie });
  assert.equal(vers.body.versions[0].label, '덮어쓰기 전 자동 저장', '덮어쓴 내용은 버전 기록에 남음');
  assert.equal(vers.body.versions[0].name, '수정');

  assert.equal((await call('PUT', 'docs/bad id', { cookie, body: { doc: doc() } })).status, 400);
  assert.equal((await call('PUT', 'docs/d-x', { cookie, body: { doc: { name: 'x' } } })).status, 400);

  assert.equal((await call('DELETE', 'docs/d-abc', { cookie })).status, 200);
  assert.equal((await call('GET', 'docs/d-abc', { cookie })).status, 404);
  assert.deepEqual((await call('GET', 'docs/d-abc/versions', { cookie })).body.versions, []);
});

test('다른 사용자의 문서는 보이지 않음', async () => {
  const a = await login('가');
  const b = await login('나');
  await call('PUT', 'docs/d-1', { cookie: a, body: { doc: doc() } });
  assert.equal((await call('GET', 'docs/d-1', { cookie: b })).status, 404);
  assert.deepEqual((await call('GET', 'docs', { cookie: b })).body.docs, []);
});

test('버전 기록: 직접 저장 → 내용 보기 → 복원 (복원 전 상태도 기록)', async () => {
  const cookie = await login();
  await call('PUT', 'docs/d-v', { cookie, body: { doc: doc({ data: { name: '첫 버전' } }) } });
  const saved = await call('POST', 'docs/d-v/versions', { cookie, body: { label: '제출용' } });
  assert.equal(saved.body.version.label, '제출용');
  assert.equal(saved.body.version.auto, false);
  await call('PUT', 'docs/d-v', { cookie, body: { doc: doc({ data: { name: '두 번째' } }), baseRev: 1 } });

  const { vid } = saved.body.version;
  const v = await call('GET', `docs/d-v/versions/${vid}`, { cookie });
  assert.equal(v.body.version.data.name, '첫 버전');

  const restored = await call('POST', `docs/d-v/versions/${vid}/restore`, { cookie, body: {} });
  assert.equal(restored.body.doc.data.name, '첫 버전');
  assert.equal(restored.body.doc.rev, 3);
  const list = (await call('GET', 'docs/d-v/versions', { cookie })).body.versions;
  assert.deepEqual(list.map((x) => x.label), ['복원 전 자동 저장', '제출용']);
  const before = await call('GET', `docs/d-v/versions/${list[0].vid}`, { cookie });
  assert.equal(before.body.version.data.name, '두 번째');
  assert.equal((await call('GET', 'docs/d-v/versions/zzzzzzzz', { cookie })).status, 404);
});

test('버전 기록 한도: 오래된 자동 기록부터 지우고 직접 저장한 버전은 남김', async () => {
  const cookie = await login();
  await call('PUT', 'docs/d-l', { cookie, body: { doc: doc() } });
  await call('POST', 'docs/d-l/versions', { cookie, body: { label: '지켜야 할 버전' } });
  let rev = 1;
  for (let i = 0; i < LIMITS.versions + 5; i++) {
    const r = await call('PUT', 'docs/d-l', { cookie, body: { doc: doc({ name: `n${i}` }), baseRev: rev, force: true } });
    rev = r.body.meta.rev;
  }
  const list = (await call('GET', 'docs/d-l/versions', { cookie })).body.versions;
  assert.equal(list.length, LIMITS.versions);
  assert.ok(list.some((v) => v.label === '지켜야 할 버전'));
});

test('이미지: 해시 확인 → 업로드(해시 검증) → 읽기', async () => {
  const cookie = await login();
  const dataURL = `data:image/png;base64,${Buffer.from('fake-png-bytes'.repeat(50)).toString('base64')}`;
  const hash = createHash('sha256').update(dataURL).digest('hex');
  const check = await call('POST', 'assets/check', { cookie, body: { hashes: [hash] } });
  assert.deepEqual(check.body.missing, [hash]);
  assert.equal((await call('PUT', `assets/${'0'.repeat(64)}`, { cookie, text: dataURL })).status, 400, '해시가 내용과 다르면 거부');
  assert.equal((await call('PUT', `assets/${hash}`, { cookie, text: 'not a data url' })).status, 400);
  assert.equal((await call('PUT', `assets/${hash}`, { cookie, text: dataURL })).status, 200);
  assert.deepEqual((await call('POST', 'assets/check', { cookie, body: { hashes: [hash] } })).body.missing, []);
  const got = await call('GET', `assets/${hash}`, { cookie });
  assert.equal(got.body, dataURL);
  assert.match(got.res.headers.get('cache-control'), /private/);
  const other = await login('다른 사람');
  assert.equal((await call('GET', `assets/${hash}`, { cookie: other })).status, 404);
});

test('내 템플릿: 저장 · 목록 · 삭제', async () => {
  const cookie = await login();
  const put = await call('PUT', 'templates/u-1', { cookie, body: { template: { name: '내 디자인', html: '<p>{{name}}</p>', schema: 'portfolio@1', evil: 1 } } });
  assert.equal(put.status, 200);
  assert.equal(put.body.template.evil, undefined, '알 수 없는 키는 버림');
  assert.equal((await call('GET', 'templates', { cookie })).body.templates[0].name, '내 디자인');
  assert.equal((await call('PUT', 'templates/u-2', { cookie, body: { template: { name: 'x' } } })).status, 400);
  await call('DELETE', 'templates/u-1', { cookie });
  assert.deepEqual((await call('GET', 'templates', { cookie })).body.templates, []);
});

test('회원 탈퇴: 모든 데이터와 세션 삭제', async () => {
  const cookie = await login();
  const keep = await login('남는 사람');
  await call('PUT', 'docs/d-1', { cookie, body: { doc: doc() } });
  await call('PUT', 'docs/d-1', { cookie: keep, body: { doc: doc() } });
  const del = await call('DELETE', 'account', { cookie });
  assert.equal(del.status, 200);
  assert.ok(del.body.deleted >= 2);
  assert.equal((await call('GET', 'auth/me', { cookie })).body.user, null);
  assert.equal((await call('GET', 'docs', { cookie })).status, 401);
  assert.equal((await call('GET', 'docs/d-1', { cookie: keep })).status, 200, '다른 사용자 데이터는 그대로');
});

test('카카오 로그인: 시작 → 콜백(state 검증 · 토큰 · 사용자 정보) → 세션', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'rest-key';
  process.env.KAKAO_CLIENT_SECRET = 'client-secret';
  t.after(() => { delete process.env.KAKAO_REST_API_KEY; delete process.env.KAKAO_CLIENT_SECRET; });

  assert.equal((await call('GET', 'auth/me')).body.providers.kakao, true);
  const start = await call('GET', `auth/kakao?return=${encodeURIComponent('#/doc/d-77')}`, { raw: true });
  assert.equal(start.status, 302);
  const auth = new URL(start.headers.get('location'));
  assert.equal(auth.origin, 'https://kauth.kakao.com');
  assert.equal(auth.searchParams.get('client_id'), 'rest-key');
  assert.equal(auth.searchParams.get('redirect_uri'), `${ORIGIN}/api/auth/kakao/callback`);
  const state = auth.searchParams.get('state');
  const oauth = cookieFrom(start, 'ps_oauth');
  assert.ok(state && oauth);

  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push([String(url), init]);
    if (String(url).startsWith('https://kauth.kakao.com/oauth/token')) return Response.json({ access_token: 'AT', token_type: 'bearer' });
    if (String(url).startsWith('https://kapi.kakao.com/v2/user/me')) {
      return Response.json({ id: 4242, kakao_account: { profile: { nickname: '카카오친구', thumbnail_image_url: 'https://k.kakaocdn.net/a.jpg', is_default_image: false } } });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  t.after(() => { globalThis.fetch = realFetch; });

  const bad = await call('GET', `auth/kakao/callback?code=C&state=wrong`, { cookie: oauth, raw: true });
  assert.equal(bad.headers.get('location'), '/#/?login_error=state');

  const cb = await call('GET', `auth/kakao/callback?code=C&state=${state}`, { cookie: oauth, raw: true });
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('location'), '/#/doc/d-77?login=1');
  const tokenReq = new URLSearchParams(String(seen[0][1].body));
  assert.equal(tokenReq.get('code'), 'C');
  assert.equal(tokenReq.get('client_secret'), 'client-secret');
  assert.equal(tokenReq.get('redirect_uri'), `${ORIGIN}/api/auth/kakao/callback`);
  assert.equal(seen[1][1].headers.Authorization, 'Bearer AT');

  const sessionCookie = cookieFrom(cb, 'ps_session');
  const me = await call('GET', 'auth/me', { cookie: sessionCookie });
  assert.deepEqual(me.body.user, { id: 'k-4242', provider: 'kakao', nickname: '카카오친구', image: 'https://k.kakaocdn.net/a.jpg' });

  const cancelled = await call('GET', `auth/kakao/callback?error=access_denied&state=${state}`, { cookie: oauth, raw: true });
  assert.equal(cancelled.headers.get('location'), '/#/doc/d-77?login_error=cancelled');
});

test('로그인 후 돌아갈 주소는 앱 안의 화면만 (오픈 리다이렉트 방지)', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'rest-key';
  t.after(() => { delete process.env.KAKAO_REST_API_KEY; });
  for (const ret of ['https://evil.example', '//evil.example', '#/new?template=x', '#/doc/../../x']) {
    const start = await call('GET', `auth/kakao?return=${encodeURIComponent(ret)}`, { raw: true });
    const payload = decodeURIComponent(cookieFrom(start, 'ps_oauth').split('=')[1]).split('.')[0];
    assert.equal(JSON.parse(Buffer.from(payload, 'base64url').toString()).ret, '#/', ret);
  }
});

test('운영 환경에서 설정이 빠지면 개발용 기능 없이 503', async (t) => {
  process.env.VERCEL = '1';
  t.after(() => { delete process.env.VERCEL; });
  const me = await call('GET', 'auth/me');
  assert.deepEqual(me.body.providers, { kakao: false, dev: false });
  assert.equal((await call('POST', 'auth/dev', { body: { name: 'x' } })).status, 404);
  const fakeCookie = 'ps_session=abc.def';
  assert.equal((await call('GET', 'docs', { cookie: fakeCookie })).status, 503);
});
