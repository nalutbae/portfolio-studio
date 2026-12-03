// 계정 · 클라우드 저장 — 카카오 로그인 세션과 /api 호출.
// 서버(API)가 없는 정적 호스팅에서는 session.available = false 로 남고, 앱은 이 브라우저 저장만 씁니다.

export const session = { available: false, user: null, providers: { kakao: false, dev: false } };
const listeners = new Set();
export const onSessionChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || (status ? `서버 오류 (${status})` : '서버에 연결하지 못했습니다.'));
    this.status = status;
    this.code = body?.code;
    this.body = body;
  }
}

async function api(method, path, body, { text = false } = {}) {
  const headers = { 'X-Requested-With': 'portfolio-studio' };
  const init = { method, headers, credentials: 'same-origin' };
  if (body !== undefined) {
    headers['Content-Type'] = text ? 'text/plain; charset=utf-8' : 'application/json';
    init.body = text ? body : JSON.stringify(body);
  }
  let res;
  try { res = await fetch(`/api/${path}`, init); } catch {
    throw new ApiError(0, { error: '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.', code: 'network' });
  }
  const isJSON = res.headers.get('content-type')?.includes('application/json');
  const data = isJSON ? await res.json().catch(() => null) : await res.text();
  if (!res.ok) {
    if (res.status === 401 && session.user) setUser(null);
    throw new ApiError(res.status, isJSON ? data : null);
  }
  return data;
}

function setUser(user) {
  const changed = (session.user?.id ?? null) !== (user?.id ?? null);
  session.user = user;
  if (changed) {
    resetCaches();
    listeners.forEach((fn) => fn(session));
  }
}

// ───────────────────────────── 로그인 ─────────────────────────────
export async function loadSession() {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin', headers: { 'X-Requested-With': 'portfolio-studio' } });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) throw new Error('no api');
    const data = await res.json();
    session.available = true;
    session.providers = { kakao: Boolean(data.providers?.kakao), dev: Boolean(data.providers?.dev) };
    setUser(data.user ?? null);
  } catch {
    session.available = false;
    setUser(null);
  }
  return session;
}

/** 로그인 버튼을 보여 줄지 (서버에 로그인 방식이 하나라도 설정됨) */
export const loginAvailable = () => session.available && (session.providers.kakao || session.providers.dev);

/** 카카오 동의 화면으로 이동 → 로그인 후 returnTo(#/doc/...)로 돌아옴 */
export function startKakaoLogin(returnTo = location.hash || '#/') {
  location.href = `/api/auth/kakao?return=${encodeURIComponent(returnTo)}`;
}

export async function devLogin(name) {
  const { user } = await api('POST', 'auth/dev', { name });
  setUser(user);
  return user;
}

export async function logout() {
  try { await api('POST', 'auth/logout', {}); } finally { setUser(null); }
}

export async function deleteAccount() {
  await api('DELETE', 'account');
  setUser(null);
}

// ───────────────────────────── 문서 ─────────────────────────────
const enc = encodeURIComponent;

export const listDocs = async () => (await api('GET', 'docs')).docs;

/** 없으면 null */
export async function getDoc(id) {
  try {
    const { doc } = await api('GET', `docs/${enc(id)}`);
    doc.data = await resolveAssets(doc.data);
    return doc;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

/** 저장 → 메타 { rev, updatedAt, ... }. baseRev가 서버와 다르면 ApiError(409, code 'conflict') */
export async function saveDoc(doc, { baseRev = doc.rev ?? 0, force = false } = {}) {
  const { data, assets } = await extractAssets(doc.data);
  await uploadAssets(assets);
  const body = { doc: { name: doc.name, template: doc.template, schema: doc.schema, data, createdAt: doc.createdAt }, baseRev, force };
  return (await api('PUT', `docs/${enc(doc.id)}`, body)).meta;
}

export const deleteDoc = (id) => api('DELETE', `docs/${enc(id)}`);

// ── 버전 기록 ──
export const listVersions = async (id) => (await api('GET', `docs/${enc(id)}/versions`)).versions;
export const saveVersion = async (id, label = '') => (await api('POST', `docs/${enc(id)}/versions`, { label })).version;

export async function getVersion(id, vid) {
  const { version } = await api('GET', `docs/${enc(id)}/versions/${enc(vid)}`);
  version.data = await resolveAssets(version.data);
  return version;
}

export async function restoreVersion(id, vid) {
  const { doc } = await api('POST', `docs/${enc(id)}/versions/${enc(vid)}/restore`, {});
  doc.data = await resolveAssets(doc.data);
  return doc;
}

// ───────────────────────────── 내 템플릿 ─────────────────────────────
let templateList = null;

function templates() {
  templateList ??= api('GET', 'templates').then((r) => r.templates).catch((e) => { templateList = null; throw e; });
  return templateList;
}
export const listTemplates = async () => structuredClone(await templates());
export async function getTemplate(id) {
  const t = (await templates()).find((x) => x.id === id);
  return t ? structuredClone(t) : null;
}
export async function putTemplate(t) {
  const { template } = await api('PUT', `templates/${enc(t.id)}`, { template: t });
  templateList = null;
  return template;
}
export async function deleteTemplate(id) {
  await api('DELETE', `templates/${enc(id)}`);
  templateList = null;
}

// ───────────────────────────── 이미지 ─────────────────────────────
// 문서의 이미지(data URL)는 SHA-256 해시 참조("ps-asset:<hash>")로 바꿔 따로 올립니다.
// 같은 이미지는 한 번만 올라가고, 문서 · 버전 기록 JSON은 작게 유지됩니다.
const REF = 'ps-asset:';
const IMAGE = /^data:image\/[a-z0-9.+-]+;base64,/i;
const MAX_ASSET = 4_000_000;
const hashOf = new Map();   // dataURL → hash
const byHash = new Map();   // hash → dataURL
const onServer = new Set(); // 이 계정에 이미 있는 해시

function resetCaches() {
  templateList = null;
  hashOf.clear();
  byHash.clear();
  onServer.clear();
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function mapStrings(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return Promise.all(value.map((v) => mapStrings(v, fn)));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = await mapStrings(v, fn);
    return out;
  }
  return value;
}

async function extractAssets(data) {
  const assets = new Map();
  if (!globalThis.crypto?.subtle) return { data, assets }; // http(비보안) 주소에서는 해시 불가 → 그대로 보냄
  const out = await mapStrings(data, async (s) => {
    if (s.length < 512 || !IMAGE.test(s)) return s;
    let hash = hashOf.get(s);
    if (!hash) { hash = await sha256(s); hashOf.set(s, hash); byHash.set(hash, s); }
    assets.set(hash, s);
    return REF + hash;
  });
  return { data: out, assets };
}

async function uploadAssets(assets) {
  const pending = [...assets.keys()].filter((h) => !onServer.has(h));
  if (!pending.length) return;
  for (let i = 0; i < pending.length; i += 300) {
    const { missing } = await api('POST', 'assets/check', { hashes: pending.slice(i, i + 300) });
    pending.slice(i, i + 300).filter((h) => !missing.includes(h)).forEach((h) => onServer.add(h));
    for (const h of missing) {
      const dataURL = assets.get(h);
      if (dataURL.length > MAX_ASSET) throw new ApiError(413, { error: '이미지 하나가 너무 커서 계정에 저장할 수 없습니다 (최대 약 3MB). 더 작은 이미지로 바꿔 주세요.', code: 'too_large' });
      await api('PUT', `assets/${h}`, dataURL, { text: true });
      onServer.add(h);
    }
  }
}

async function resolveAssets(data) {
  const refs = new Set();
  await mapStrings(data, (s) => { if (s.startsWith(REF)) refs.add(s.slice(REF.length)); return s; });
  const need = [...refs].filter((h) => !byHash.has(h));
  for (let i = 0; i < need.length; i += 4) {
    await Promise.all(need.slice(i, i + 4).map(async (h) => {
      try {
        const url = await api('GET', `assets/${h}`);
        byHash.set(h, url);
        hashOf.set(url, h);
        onServer.add(h);
      } catch (e) { console.warn('이미지를 불러오지 못했습니다', h, e); }
    }));
  }
  return mapStrings(data, (s) => (s.startsWith(REF) ? byHash.get(s.slice(REF.length)) ?? '' : s));
}
