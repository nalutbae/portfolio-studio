#!/usr/bin/env node
// 템플릿 + 샘플 문서 → 완성 HTML (QA · 썸네일용). 앱과 같은 엔진(src/engine.js)을 씁니다.
//   node scripts/render.mjs editorial-dark developer out.html
//   node scripts/render.mjs --all out/          # 모든 템플릿 × 모든 샘플
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderDocument, schemaFields } from '../src/engine.js';

const ROOT = new URL('../', import.meta.url);
const read = async (p) => readFile(new URL(p, ROOT), 'utf8');
const json = async (p) => JSON.parse(await read(p));

export async function renderSample(templateId, sampleId, { screen = true } = {}) {
  const meta = await json(`templates/${templateId}/template.json`);
  const tpl = await read(`templates/${templateId}/${meta.html}`);
  const schema = await json('schemas/portfolio.json');
  const { samples } = await json('samples/index.json');
  const s = samples.find((x) => x.id === sampleId);
  if (!s) throw new Error(`샘플 없음: ${sampleId}`);
  const doc = await json(`samples/${s.file}`);
  // 파일로 열어도 fonts/ · samples/ 상대경로가 풀리도록 프로젝트 루트를 base로
  return renderDocument(tpl, doc.data, schemaFields(schema), { screen, head: `<base href="${ROOT.href}">` });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [a, b, c] = process.argv.slice(2);
  if (a === '--all') {
    const outDir = pathToFileURL(`${resolve(b ?? 'out')}/`);
    await mkdir(outDir, { recursive: true });
    const { templates } = await json('templates/index.json');
    const { samples } = await json('samples/index.json');
    for (const t of templates) for (const s of samples) {
      await writeFile(new URL(`${t}--${s.id}.html`, outDir), await renderSample(t, s.id));
      console.log(`${t} × ${s.id}`);
    }
  } else if (a && b) {
    const html = await renderSample(a, b);
    if (c) await writeFile(c, html); else process.stdout.write(html);
  } else {
    console.log('사용법: node scripts/render.mjs <templateId> <sampleId> [out.html] | --all [outDir]');
  }
}
