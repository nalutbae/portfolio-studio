// 템플릿 · 스키마 · 샘플 불러오기. 내장 템플릿은 정적 파일(templates/), 내 템플릿은 내 계정 또는 이 브라우저(repo.js).
import { schemaFields } from './engine.js';
import * as repo from './repo.js';

const cache = new Map();
async function fetchJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} (${r.status})`); return r.json(); }));
  return cache.get(url);
}
async function fetchText(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} (${r.status})`); return r.text(); }));
  return cache.get(url);
}

export const STANDARD_SCHEMA = 'portfolio@1';
export const loadSchema = () => fetchJSON('schemas/portfolio.json');

/** 내장 템플릿 메타 목록 (html 제외) */
export async function builtinTemplates() {
  const { templates } = await fetchJSON('templates/index.json');
  return Promise.all(templates.map(async (id) => {
    const meta = await fetchJSON(`templates/${id}/template.json`);
    return { ...meta, id, builtin: true, thumb: `templates/${id}/thumb.png` };
  }));
}

export async function userTemplates() {
  return (await repo.templates.all()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export async function allTemplates() {
  const [b, u] = await Promise.all([builtinTemplates(), userTemplates()]);
  return [...b, ...u];
}

/** id로 템플릿 전체 (html 포함) */
export async function getTemplate(id) {
  const builtin = (await builtinTemplates()).find((t) => t.id === id);
  if (builtin) return { ...builtin, html: await fetchText(`templates/${id}/${builtin.html}`) };
  const user = await repo.templates.get(id);
  if (user) return user;
  throw new Error(`템플릿을 찾을 수 없습니다: ${id}`);
}

export const starterHTML = () => fetchText('templates/_starter/template.html');

/** 템플릿이 쓰는 필드 목록 */
export async function fieldsOf(tpl) {
  if (tpl.schema === STANDARD_SCHEMA || !tpl.fields) return schemaFields(await loadSchema());
  return tpl.fields;
}

/** 편집 폼용 그룹 */
export async function groupsOf(tpl) {
  if (tpl.schema === STANDARD_SCHEMA || !tpl.fields) return (await loadSchema()).groups;
  return [{ title: '필드', fields: tpl.fields }];
}

export async function samples() {
  return (await fetchJSON('samples/index.json')).samples;
}

export async function loadSample(id) {
  const s = (await samples()).find((x) => x.id === id);
  if (!s) throw new Error(`샘플 없음: ${id}`);
  return structuredClone(await fetchJSON(`samples/${s.file}`));
}
