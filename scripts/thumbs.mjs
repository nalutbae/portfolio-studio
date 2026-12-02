#!/usr/bin/env node
// 내장 템플릿 썸네일(templates/<id>/thumb.png) 생성 — 템플릿 디자인을 바꾼 뒤 실행하세요.
// 로컬 Chrome(또는 Edge)이 필요합니다. 경로가 다르면 CHROME_PATH 환경변수로 지정.
//   node scripts/thumbs.mjs
import { readFile, writeFile, mkdtemp, rm, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { renderSample } from './render.mjs';

const run = promisify(execFile);
const ROOT = new URL('../', import.meta.url);

async function findChrome() {
  const c = [process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const p of c) { if (!p) continue; try { await access(p); return p; } catch { /* 다음 */ } }
  throw new Error('Chrome을 찾지 못했습니다. CHROME_PATH 환경변수를 지정하세요.');
}

const chrome = await findChrome();
const tmp = await mkdtemp(join(tmpdir(), 'ps-thumb-'));
const { templates } = JSON.parse(await readFile(new URL('templates/index.json', ROOT), 'utf8'));
for (const id of templates) {
  const meta = JSON.parse(await readFile(new URL(`templates/${id}/template.json`, ROOT), 'utf8'));
  // 첫 페이지만 화면 맨 위에 오도록 화면용 여백 · 그림자를 끈 상태로 렌더
  let html = await renderSample(id, meta.showcase ?? 'developer', { screen: false });
  html = html.replace('</head>', '<style>html,body{margin:0;padding:0;background:#fff}.sheet{box-shadow:none!important;margin:0!important}</style></head>');
  const file = join(tmp, `${id}.html`);
  await writeFile(file, html);
  const out = fileURLToPath(new URL(`templates/${id}/thumb.png`, ROOT));
  // A4 폭 794px · 높이는 썸네일 비율(210:230)에 맞춰 870px, 0.5배로 저장
  await run(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${join(tmp, 'profile')}`,
    '--window-size=794,870', '--force-device-scale-factor=0.5', '--virtual-time-budget=8000', `--screenshot=${out}`, pathToFileURL(file).href]);
  console.log(`templates/${id}/thumb.png`);
}
await rm(tmp, { recursive: true, force: true });
