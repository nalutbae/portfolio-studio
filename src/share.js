// 템플릿 공유 — 서버 없이 ① 링크(템플릿을 압축해 URL #에 담음) ② 파일(.json)로 주고받습니다.
// 링크의 # 뒤 내용은 서버로 전송되지 않으므로 배포 서버에 템플릿이 저장되지 않습니다.
import { uid } from './ui.js';
import { parse } from './engine.js';

export const TEMPLATE_FORMAT = 'portfolio-studio/template@1';
export const DOCUMENT_FORMAT = 'portfolio-studio/document@1';
const TEMPLATE_KEYS = ['name', 'description', 'author', 'version', 'tags', 'schema', 'accent', 'layout', 'fields', 'html'];

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

export function templatePackage(tpl) {
  return { format: TEMPLATE_FORMAT, template: pick(tpl, TEMPLATE_KEYS) };
}

/** 패키지(JSON) → 저장할 내 템플릿 객체. 형식이 틀리면 오류 */
export function templateFromPackage(pkg) {
  const t = pkg?.format === TEMPLATE_FORMAT ? pkg.template : null;
  if (!t || typeof t.html !== 'string' || !t.name) throw new Error('Portfolio Studio 템플릿 파일이 아닙니다.');
  parse(t.html); // 문법 검사 (오류면 예외)
  if (t.schema !== 'portfolio@1' && !Array.isArray(t.fields)) throw new Error('템플릿에 필드 정의(fields)가 없습니다.');
  const now = Date.now();
  return { ...pick(t, TEMPLATE_KEYS), id: uid('u-'), origin: 'imported', createdAt: now, updatedAt: now };
}

export function documentPackage(doc) {
  return { format: DOCUMENT_FORMAT, name: doc.name, template: doc.template, schema: doc.schema, data: doc.data };
}

export function documentFromPackage(pkg) {
  if (pkg?.format !== DOCUMENT_FORMAT || typeof pkg.data !== 'object') throw new Error('Portfolio Studio 문서 파일이 아닙니다.');
  const now = Date.now();
  return { id: uid('d-'), name: pkg.name || '가져온 문서', template: pkg.template, schema: pkg.schema ?? 'portfolio@1', data: pkg.data, createdAt: now, updatedAt: now };
}

// ── 압축 + base64url ──
async function pipe(bytes, transform) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
}
function toB64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function encodePayload(obj) {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'undefined') return `j${toB64url(json)}`;
  return `z${toB64url(await pipe(json, new CompressionStream('deflate-raw')))}`;
}

export async function decodePayload(s) {
  const kind = s[0];
  let bytes = fromB64url(s.slice(1));
  if (kind === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (kind !== 'j') throw new Error('알 수 없는 공유 링크 형식입니다.');
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function shareLink(tpl) {
  const base = `${location.origin}${location.pathname}`;
  return `${base}#/import?t=${await encodePayload(templatePackage(tpl))}`;
}
