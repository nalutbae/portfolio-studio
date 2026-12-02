// Portfolio Studio 템플릿 엔진 — Mustache 문법의 부분집합 + 스키마 기반 값 정규화.
// DOM에 의존하지 않으므로 브라우저와 Node(테스트·썸네일 스크립트)에서 같이 씁니다.
//
//   {{key}}            값 출력 (HTML 이스케이프)
//   {{key|기본값}}     값이 비어 있으면 기본값 출력
//   {{{key}}} {{&key}} 이스케이프 없이 출력
//   {{#key}}…{{/key}}  목록이면 반복, 값이 있으면 한 번 출력
//   {{^key}}…{{/key}}  값이 비었거나 목록이 비었을 때만 출력
//   {{.}}              반복 중인 현재 값 (lines · tags 목록)
//   {{@num}} {{@number}} {{@index}} {{@count}} {{@first}} {{@last}} {{@odd}} {{@even}}
//   {{! 주석 }}

export class SafeHTML {
  constructor(html) { this.html = String(html ?? ''); }
  toString() { return this.html; }
}

export class TemplateError extends Error {
  constructor(message, line) {
    super(line ? `${line}번째 줄: ${message}` : message);
    this.line = line;
  }
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** 여러 줄 텍스트 → 이스케이프 + **굵게** → <strong> + 줄바꿈 → <br> */
export function richtext(src) {
  let h = escapeHTML(src ?? '').replace(/\r\n?/g, '\n').trim();
  h = h.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
  return new SafeHTML(h.replace(/\n/g, '<br>'));
}

export const toLines = (v) =>
  Array.isArray(v) ? v.map(String).filter(Boolean)
    : String(v ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

export const toTags = (v) =>
  Array.isArray(v) ? v.map(String).filter(Boolean)
    : String(v ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

export const urlLabel = (v) =>
  String(v ?? '').trim().replace(/^[a-z]+:\/\//i, '').replace(/^mailto:/i, '').replace(/^www\./i, '').replace(/\/$/, '');

// ───────────────────────── 파서 ─────────────────────────
const TAG = /\{\{(\{)?\s*([#^/!&])?\s*([\s\S]*?)\s*\}?\}\}/g;

export function parse(tpl) {
  const root = { type: 'root', children: [] };
  const stack = [root];
  const lineOf = (i) => tpl.slice(0, i).split('\n').length;
  let last = 0;
  let m;
  TAG.lastIndex = 0;
  while ((m = TAG.exec(tpl))) {
    const top = stack[stack.length - 1];
    if (m.index > last) top.children.push({ type: 'text', value: tpl.slice(last, m.index) });
    last = TAG.lastIndex;
    const [, triple, sigil = '', body] = m;
    if (sigil === '!') continue;
    if (!body) throw new TemplateError('비어 있는 {{ }} 태그가 있습니다', lineOf(m.index));
    if (sigil === '#' || sigil === '^') {
      const node = { type: sigil === '#' ? 'section' : 'inverted', key: body, children: [], line: lineOf(m.index) };
      top.children.push(node);
      stack.push(node);
    } else if (sigil === '/') {
      if (top.type === 'root') throw new TemplateError(`여는 태그 없이 {{/${body}}}가 나왔습니다`, lineOf(m.index));
      if (top.key !== body) throw new TemplateError(`{{#${top.key}}}(${top.line}번째 줄)를 {{/${body}}}로 닫았습니다`, lineOf(m.index));
      stack.pop();
    } else {
      const bar = body.indexOf('|');
      top.children.push({
        type: 'var',
        key: (bar < 0 ? body : body.slice(0, bar)).trim(),
        fallback: bar < 0 ? null : body.slice(bar + 1),
        raw: Boolean(triple) || sigil === '&',
      });
    }
  }
  if (last < tpl.length) stack[stack.length - 1].children.push({ type: 'text', value: tpl.slice(last) });
  if (stack.length > 1) {
    const open = stack[stack.length - 1];
    throw new TemplateError(`{{#${open.key}}}를 닫는 {{/${open.key}}}가 없습니다`, open.line);
  }
  return root;
}

// ───────────────────────── 렌더러 ─────────────────────────
const isEmpty = (v) =>
  v == null || v === false || v === '' ||
  (Array.isArray(v) && v.length === 0) ||
  (v instanceof SafeHTML && v.html === '');

function lookup(key, stack) {
  if (key === '.') return stack[stack.length - 1].value;
  if (key[0] === '@') {
    for (let i = stack.length - 1; i >= 0; i--) {
      const loop = stack[i].loop;
      if (!loop) continue;
      const n = loop.index + 1;
      switch (key) {
        case '@index': return loop.index;
        case '@number': return n;
        case '@num': return String(n).padStart(2, '0');
        case '@count': return loop.count;
        case '@first': return loop.index === 0;
        case '@last': return loop.index === loop.count - 1;
        case '@odd': return n % 2 === 1;
        case '@even': return n % 2 === 0;
        default: return undefined;
      }
    }
    return undefined;
  }
  const [head, ...rest] = key.split('.');
  for (let i = stack.length - 1; i >= 0; i--) {
    const v = stack[i].value;
    if (v && typeof v === 'object' && !(v instanceof SafeHTML) && head in v) {
      return rest.reduce((acc, k) => (acc == null ? acc : acc[k]), v[head]);
    }
  }
  return undefined;
}

function out(v, node) {
  if (isEmpty(v) && v !== 0) return node.fallback ?? '';
  if (v instanceof SafeHTML) return v.html;
  if (Array.isArray(v)) v = v.join(', ');
  return node.raw ? String(v) : escapeHTML(v);
}

function renderNodes(nodes, stack) {
  let s = '';
  for (const n of nodes) {
    if (n.type === 'text') s += n.value;
    else if (n.type === 'var') s += out(lookup(n.key, stack), n);
    else if (n.type === 'section') {
      const v = lookup(n.key, stack);
      if (Array.isArray(v)) {
        v.forEach((item, index) => { s += renderNodes(n.children, [...stack, { value: item, loop: { index, count: v.length } }]); });
      } else if (!isEmpty(v)) {
        s += renderNodes(n.children, [...stack, { value: v }]);
      }
    } else if (n.type === 'inverted') {
      if (isEmpty(lookup(n.key, stack))) s += renderNodes(n.children, stack);
    }
  }
  return s;
}

/** 템플릿 문자열 + (정규화된) 데이터 → HTML */
export function render(tpl, data) {
  return renderNodes(parse(tpl).children, [{ value: data ?? {} }]);
}

// ───────────────────────── 스키마 ─────────────────────────
export const schemaFields = (schema) =>
  Array.isArray(schema) ? schema : (schema?.groups ?? []).flatMap((g) => g.fields ?? []);

/** 편집기의 원본 값 → 템플릿용 값 (필드 타입별 변환). 스키마에 없는 키는 그대로 통과 */
export function normalize(data = {}, fields = []) {
  const res = {};
  for (const f of fields) {
    const v = data?.[f.key];
    switch (f.type) {
      case 'richtext': res[f.key] = richtext(v); break;
      case 'html': res[f.key] = new SafeHTML(v ?? ''); break;
      case 'lines': res[f.key] = toLines(v); break;
      case 'tags': res[f.key] = toTags(v); break;
      case 'list': res[f.key] = (Array.isArray(v) ? v : []).map((item) => normalize(item, f.fields ?? [])); break;
      case 'url':
        res[f.key] = v == null ? '' : String(v).trim();
        res[`${f.key}_label`] = urlLabel(v);
        break;
      default: res[f.key] = v == null ? '' : String(v);
    }
  }
  for (const k of Object.keys(data ?? {})) if (!(k in res)) res[k] = data[k];
  return res;
}

/** 스키마 기본값으로 빈 문서 데이터 만들기 */
export function defaultData(fields, { sample = false } = {}) {
  const d = {};
  for (const f of fields) {
    if (f.type === 'list') {
      const n = sample ? Math.max(f.sampleCount ?? 2, 1) : 0;
      d[f.key] = Array.isArray(f.default) ? structuredClone(f.default)
        : Array.from({ length: n }, () => defaultData(f.fields ?? [], { sample }));
    } else if (f.default != null) {
      d[f.key] = f.default;
    } else if (sample && !['image', 'color', 'url'].includes(f.type)) {
      d[f.key] = f.type === 'lines' ? `${f.label} 1\n${f.label} 2` : f.label;
    } else {
      d[f.key] = '';
    }
  }
  return d;
}

/** 이름으로 필드 타입 추측 */
export function guessType(key) {
  const k = key.toLowerCase();
  if (/(^|_)(img|image|photo|avatar|logo|thumb|picture|cover)(_|$|\d)/.test(k)) return 'image';
  if (/(url|link|href|website|homepage|(^|_)site$)/.test(k)) return 'url';
  if (/(color|accent)/.test(k)) return 'color';
  if (/(tags|keywords|stack)$/.test(k)) return 'tags';
  if (/(desc|description|about|intro|summary|bio|message|body|content|detail)/.test(k)) return 'richtext';
  return 'text';
}

const labelOf = (key) => key.replace(/_/g, ' ');

/**
 * 템플릿에 쓰인 토큰으로 필드 목록 초안 만들기 (템플릿 편집기의 "필드 자동 생성").
 * - {{#key}} 안에서 {{.}}를 쓰면 lines, 자기 자신({{key}})을 쓰면 조건부 단일 값, 그 밖은 list
 */
export function inferFields(tpl) {
  const tree = parse(tpl);
  const add = (fields, key, field) => {
    const base = key.split('.')[0];
    if (!base || base[0] === '@' || base === '.') return;
    if (base.endsWith('_label') && fields.some((f) => f.key === base.slice(0, -6))) return;
    const ex = fields.find((f) => f.key === base);
    if (!ex) fields.push({ key: base, label: labelOf(base), ...field });
    else if (field.type === 'list' && ex.type === 'list') {
      for (const sub of field.fields) if (!ex.fields.some((f) => f.key === sub.key)) ex.fields.push(sub);
    }
  };
  // 같은 범위의 변수만 (중첩 목록 안은 제외, {{#@first}} 같은 반복 메타 조건은 포함)
  const scopeKeys = (nodes) => nodes.flatMap((c) =>
    c.type === 'var' ? [c.key] : (c.type !== 'text' && c.key?.[0] === '@') ? scopeKeys(c.children) : []);
  const walk = (nodes, fields) => {
    for (const n of nodes) {
      if (n.type === 'var') add(fields, n.key, { type: guessType(n.key) });
      else if (n.type === 'section' || n.type === 'inverted') {
        if (n.key[0] === '@') { walk(n.children, fields); continue; }
        const keys = scopeKeys(n.children);
        const usesDot = keys.includes('.');
        const selfRef = keys.includes(n.key);
        if (n.type === 'inverted' || selfRef) {
          walk(n.children, fields);
        } else if (usesDot) {
          add(fields, n.key, { type: /tags|keywords|stack/.test(n.key) ? 'tags' : 'lines' });
        } else {
          const sub = [];
          walk(n.children, sub);
          if (sub.length) add(fields, n.key, { type: 'list', fields: sub });
          else add(fields, n.key, { type: 'text' });
        }
      }
    }
  };
  const fields = [];
  walk(tree.children, fields);
  return fields;
}

// ───────────────────────── 문서 감싸기 ─────────────────────────
/** 공유 템플릿이 스크립트·외부 전송을 못 하도록 막는 CSP (미리보기·내보내기 HTML 공통) */
export const TEMPLATE_CSP =
  "default-src 'self' data: blob: https:; script-src 'none'; object-src 'none'; base-uri 'self'; " +
  "style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; " +
  "connect-src 'none'; frame-src 'none'; form-action 'none'";

/** 화면에서 볼 때만 적용되는 기본 스타일 (페이지 사이 간격·그림자) */
export const SCREEN_CSS =
  '@media screen{html{background:#d7d9de}body{margin:0;padding:24px 0}' +
  '.page{margin:0 auto 24px;box-shadow:0 8px 28px rgba(15,20,30,.18)}' +
  '.ps-overflow{outline:3px solid #ff3b30;outline-offset:-3px}}';

export function wrapDocument(html, { csp = true, screen = true, head = '' } = {}) {
  const top = (csp ? `<meta http-equiv="Content-Security-Policy" content="${TEMPLATE_CSP}">` : '') + head;
  const bottom = screen ? `<style data-ps="screen">${SCREEN_CSS}</style>` : '';
  let doc = html;
  if (/<head[^>]*>/i.test(doc)) doc = doc.replace(/<head[^>]*>/i, (m) => `${m}${top}`);
  else doc = `<head>${top}</head>${doc}`;
  if (/<\/head>/i.test(doc)) doc = doc.replace(/<\/head>/i, `${bottom}</head>`);
  return doc;
}

/** 템플릿 + 원본 데이터 + 필드 → 완성 HTML */
export function renderDocument(tpl, data, fields, opts) {
  return wrapDocument(render(tpl, normalize(data, fields)), opts);
}
