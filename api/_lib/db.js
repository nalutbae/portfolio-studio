// 저장소 — Upstash Redis(REST API, Vercel Marketplace에서 연결하면 환경 변수가 자동으로 들어옴).
// 로컬 개발(npm run dev)에서 환경 변수가 없으면 .data/dev-db.json 파일에 저장하는 메모리 DB를 씁니다.
// 쓰는 Redis 명령: GET SET DEL EXISTS · HGET HSET HDEL HGETALL HLEN · LPUSH LRANGE LTRIM LREM · SCAN
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { HttpError } from './http.js';
import { isLocalDev } from './session.js';

const restURL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const restToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const storageConfigured = () => Boolean(restURL() && restToken()) || isLocalDev();

let memory = null;

function backend() {
  const url = restURL();
  const token = restToken();
  if (url && token) {
    const call = (endpoint) => (cmds) => upstash(`${url.replace(/\/+$/, '')}/${endpoint}`, token, cmds);
    return { pipe: call('pipeline'), tx: call('multi-exec') };
  }
  if (isLocalDev()) return (memory ??= memoryBackend(process.env.PS_DEV_DB || null));
  throw new HttpError(503, '서버 설정 오류: 저장소(Upstash Redis)가 연결되지 않았습니다.', { code: 'config' });
}

async function upstash(endpoint, token, cmds) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds.map((c) => c.map(String))),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(out)) throw new Error(`Upstash 오류 (${res.status}): ${out?.error ?? ''}`);
  return out.map((r) => { if (r.error) throw new Error(`Upstash 명령 오류: ${r.error}`); return r.result; });
}

export const db = {
  /** 여러 명령을 한 번에 (원자성 없음) → 결과 배열 */
  pipe: (cmds) => backend().pipe(cmds),
  /** 여러 명령을 트랜잭션으로 (MULTI/EXEC) → 결과 배열 */
  tx: (cmds) => backend().tx(cmds),
  cmd: async (...args) => (await backend().pipe([args]))[0],
};

/** 테스트용: 메모리 DB 초기화 */
export function resetMemoryDB() { memory = null; }

// ── 로컬 개발용 메모리 DB (Redis 명령 일부를 같은 결과 형식으로 흉내) ──
const WRITES = new Set(['SET', 'DEL', 'HSET', 'HDEL', 'LPUSH', 'LTRIM', 'LREM']);

function memoryBackend(file) {
  const m = new Map(); // key → string | Map(hash) | string[](list)
  if (file) {
    try {
      for (const [k, { t, v }] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) m.set(k, t === 'h' ? new Map(Object.entries(v)) : v);
    } catch { /* 처음 실행 */ }
  }
  const save = () => {
    if (!file) return;
    const out = {};
    for (const [k, v] of m) out[k] = v instanceof Map ? { t: 'h', v: Object.fromEntries(v) } : { t: Array.isArray(v) ? 'l' : 's', v };
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(out));
    renameSync(`${file}.tmp`, file);
  };
  const hash = (k, create) => {
    let v = m.get(k);
    if (!(v instanceof Map)) { if (!create) return null; v = new Map(); m.set(k, v); }
    return v;
  };
  const list = (k, create) => {
    let v = m.get(k);
    if (!Array.isArray(v)) { if (!create) return null; v = []; m.set(k, v); }
    return v;
  };
  const span = (len, start, stop) => {
    let s = Number(start); let e = Number(stop);
    if (s < 0) s = Math.max(0, len + s);
    if (e < 0) e = len + e;
    return [s, Math.min(e, len - 1)];
  };
  const glob = (p) => new RegExp(`^${String(p).split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  const s = (v) => String(v);

  const exec = ([cmd, ...a]) => {
    switch (s(cmd).toUpperCase()) {
      case 'GET': { const v = m.get(a[0]); return typeof v === 'string' ? v : null; }
      case 'SET': m.set(a[0], s(a[1])); return 'OK';
      case 'DEL': return a.filter((k) => m.delete(k)).length;
      case 'EXISTS': return a.filter((k) => m.has(k)).length;
      case 'HGET': return hash(a[0])?.get(s(a[1])) ?? null;
      case 'HSET': {
        const h = hash(a[0], true);
        let added = 0;
        for (let i = 1; i < a.length; i += 2) { if (!h.has(s(a[i]))) added++; h.set(s(a[i]), s(a[i + 1])); }
        return added;
      }
      case 'HDEL': {
        const h = hash(a[0]);
        if (!h) return 0;
        const n = a.slice(1).filter((f) => h.delete(s(f))).length;
        if (!h.size) m.delete(a[0]);
        return n;
      }
      case 'HGETALL': return [...(hash(a[0]) ?? new Map())].flat();
      case 'HLEN': return hash(a[0])?.size ?? 0;
      case 'LPUSH': { const l = list(a[0], true); for (const v of a.slice(1)) l.unshift(s(v)); return l.length; }
      case 'LRANGE': { const l = list(a[0]) ?? []; const [b, e] = span(l.length, a[1], a[2]); return b > e ? [] : l.slice(b, e + 1); }
      case 'LTRIM': {
        const l = list(a[0]);
        if (!l) return 'OK';
        const [b, e] = span(l.length, a[1], a[2]);
        const kept = b > e ? [] : l.slice(b, e + 1);
        if (kept.length) m.set(a[0], kept); else m.delete(a[0]);
        return 'OK';
      }
      case 'LREM': {
        const l = list(a[0]);
        if (!l) return 0;
        let left = Number(a[1]) || Infinity;
        let n = 0;
        for (let i = 0; i < l.length && left > 0;) { if (l[i] === s(a[2])) { l.splice(i, 1); n++; left--; } else i++; }
        if (!l.length) m.delete(a[0]);
        return n;
      }
      case 'SCAN': {
        const i = a.findIndex((x) => s(x).toUpperCase() === 'MATCH');
        const re = glob(i >= 0 ? a[i + 1] : '*');
        return ['0', [...m.keys()].filter((k) => re.test(k))];
      }
      default: throw new Error(`메모리 DB가 지원하지 않는 명령: ${cmd}`);
    }
  };
  const run = async (cmds) => {
    const out = cmds.map(exec);
    if (cmds.some((c) => WRITES.has(s(c[0]).toUpperCase()))) save();
    return out;
  };
  return { pipe: run, tx: run };
}
