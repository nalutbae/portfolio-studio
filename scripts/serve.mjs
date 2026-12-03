#!/usr/bin/env node
// 개발용 서버 (의존성 없음) — 정적 파일 + /api (Vercel 함수와 같은 코드 api/_lib/router.js).
// ES 모듈은 file:// 로 열 수 없어서 로컬 서버가 필요합니다.
//   node scripts/serve.mjs [port]   → http://localhost:5173
//
// .env.local · .env 의 환경 변수를 읽습니다 (.env.example 참고).
// 저장소(Upstash) 환경 변수가 없으면 .data/dev-db.json 에 저장하고, "개발용 로그인"을 쓸 수 있습니다.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 5173);
const MAX_BODY = 4.5 * 1024 * 1024; // Vercel 함수 요청 한도와 같게
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8',
};

function loadEnv(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || m[1] in process.env) continue;
    const v = m[2];
    process.env[m[1]] = /^(['"]).*\1$/.test(v) ? v.slice(1, -1) : v.replace(/\s+#.*$/, '');
  }
}
loadEnv(join(ROOT, '.env.local'));
loadEnv(join(ROOT, '.env'));
process.env.PS_LOCAL_DEV ??= '1';
process.env.PS_DEV_DB ??= join(ROOT, '.data', 'dev-db.json');
const { handle } = await import('../api/_lib/router.js');

async function api(req, res) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) { res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' }); res.end('{"error":"요청이 너무 큽니다."}'); return; }
    chunks.push(c);
  }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const request = new Request(`http://${req.headers.host ?? `localhost:${PORT}`}${req.url}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined });
  const response = await handle(request);
  const out = {};
  response.headers.forEach((v, k) => { if (k !== 'set-cookie') out[k] = v; });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) out['set-cookie'] = cookies;
  res.writeHead(response.status, out);
  res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
}

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/api' || path.startsWith('/api/')) { await api(req, res); return; }
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT.replace(/[\\/]$/, '') + sep) && file !== ROOT) throw Object.assign(new Error('forbidden'), { code: 403 });
    // .env · .data · .git 같은 숨김 파일은 내보내지 않음
    if (relative(ROOT, file).split(sep).some((s) => s.startsWith('.'))) throw Object.assign(new Error('not found'), { code: 404 });
    if (!(await stat(file)).isFile()) throw Object.assign(new Error('not found'), { code: 404 });
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch (e) {
    if (res.headersSent) { console.error(e); res.end(); return; }
    if (typeof e.code !== 'number' && !['ENOENT', 'ENOTDIR', 'EISDIR'].includes(e.code)) console.error(e);
    res.writeHead(e.code === 403 ? 403 : 404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(e.code === 403 ? 'forbidden' : 'not found');
  }
}).listen(PORT, () => {
  const upstash = Boolean((process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN));
  console.log(`Portfolio Studio → http://localhost:${PORT}`);
  console.log(`  카카오 로그인 : ${process.env.KAKAO_REST_API_KEY ? '설정됨' : '꺼짐 (.env 에 KAKAO_REST_API_KEY)'} · 개발용 로그인: 켜짐`);
  console.log(`  계정 저장소   : ${upstash ? 'Upstash Redis' : relative(ROOT, process.env.PS_DEV_DB)}`);
});
