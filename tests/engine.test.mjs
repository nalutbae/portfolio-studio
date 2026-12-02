import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  render, normalize, richtext, parse, inferFields, defaultData, wrapDocument, schemaFields, TemplateError,
} from '../src/engine.js';

test('변수 출력은 HTML 이스케이프', () => {
  assert.equal(render('<b>{{name}}</b>', { name: '<A & B>' }), '<b>&lt;A &amp; B&gt;</b>');
});

test('{{{raw}}} 와 {{&raw}} 는 이스케이프하지 않음', () => {
  assert.equal(render('{{{h}}}|{{& h}}', { h: '<i>x</i>' }), '<i>x</i>|<i>x</i>');
});

test('기본값 문법 {{key|기본값}}', () => {
  assert.equal(render('{{accent|#ee5a1f}}', { accent: '' }), '#ee5a1f');
  assert.equal(render('{{accent|#ee5a1f}}', { accent: '#123456' }), '#123456');
});

test('목록 반복과 @num / @first / @last', () => {
  const tpl = '{{#items}}[{{@num}}:{{title}}{{#@last}}!{{/@last}}]{{/items}}';
  assert.equal(render(tpl, { items: [{ title: 'a' }, { title: 'b' }] }), '[01:a][02:b!]');
});

test('조건부 섹션과 반전 섹션', () => {
  const tpl = '{{#photo}}<img src="{{photo}}">{{/photo}}{{^photo}}없음{{/photo}}';
  assert.equal(render(tpl, { photo: 'a.png' }), '<img src="a.png">');
  assert.equal(render(tpl, { photo: '' }), '없음');
  assert.equal(render('{{^list}}비었음{{/list}}', { list: [] }), '비었음');
});

test('중첩 목록 안에서 바깥 값 참조', () => {
  const tpl = '{{#projects}}{{title}}({{#metrics}}{{value}}{{/metrics}})-{{accent}};{{/projects}}';
  const data = { accent: 'red', projects: [{ title: 'P', metrics: [{ value: 1 }, { value: 2 }] }] };
  assert.equal(render(tpl, data), 'P(12)-red;');
});

test('normalize: richtext · lines · tags · url_label', () => {
  const fields = [
    { key: 'about', type: 'richtext' },
    { key: 'items', type: 'lines' },
    { key: 'tags', type: 'tags' },
    { key: 'site', type: 'url' },
    { key: 'list', type: 'list', fields: [{ key: 't', type: 'text' }, { key: 'd', type: 'richtext' }] },
  ];
  const d = normalize({ about: '첫 줄 **강조**\n<둘째>', items: 'a\n\n b ', tags: 'x, y,z', site: 'https://www.example.com/me/', list: [{}] }, fields);
  assert.equal(d.about.html, '첫 줄 <strong>강조</strong><br>&lt;둘째&gt;');
  assert.deepEqual(d.items, ['a', 'b']);
  assert.deepEqual(d.tags, ['x', 'y', 'z']);
  assert.equal(d.site_label, 'example.com/me');
  assert.equal(d.list[0].t, '');
  assert.equal(render('{{#items}}<li>{{.}}</li>{{/items}}', d), '<li>a</li><li>b</li>');
  assert.equal(render('{{about}}', d), d.about.html);
});

test('richtext 단독', () => {
  assert.equal(richtext('a\r\nb').html, 'a<br>b');
});

test('문법 오류는 줄 번호와 함께 TemplateError', () => {
  assert.throws(() => parse('a\n{{#x}}\nb'), (e) => e instanceof TemplateError && e.line === 2);
  assert.throws(() => parse('{{#x}}{{/y}}'), TemplateError);
  assert.throws(() => parse('{{/x}}'), TemplateError);
});

test('inferFields: 목록 · lines · 조건부 · 타입 추측', () => {
  const tpl = `{{name}} <img src="{{avatar}}"> {{#site}}<a href="{{site}}">{{site_label}}</a>{{/site}}
    {{#projects}}{{title}} {{description}} {{#tags}}{{.}}{{/tags}}{{/projects}} {{accent|#000}}`;
  const f = inferFields(tpl);
  const byKey = Object.fromEntries(f.map((x) => [x.key, x]));
  assert.equal(byKey.name.type, 'text');
  assert.equal(byKey.avatar.type, 'image');
  assert.equal(byKey.site.type, 'url');
  assert.equal(byKey.accent.type, 'color');
  assert.equal(byKey.projects.type, 'list');
  assert.deepEqual(byKey.projects.fields.map((x) => [x.key, x.type]), [['title', 'text'], ['description', 'richtext'], ['tags', 'tags']]);
  assert.ok(!byKey.site_label);
});

test('defaultData: 샘플 값 채우기', () => {
  const fields = [{ key: 'a', label: '제목', type: 'text' }, { key: 'l', label: '목록', type: 'list', fields: [{ key: 'x', label: 'X', type: 'text' }] }];
  assert.deepEqual(defaultData(fields), { a: '', l: [] });
  assert.deepEqual(defaultData(fields, { sample: true }), { a: '제목', l: [{ x: 'X' }, { x: 'X' }] });
});

test('wrapDocument: CSP 메타와 화면 스타일 주입', () => {
  const html = wrapDocument('<html><head><title>t</title></head><body></body></html>');
  assert.match(html, /<head><meta http-equiv="Content-Security-Policy"[^>]+script-src 'none'/);
  assert.match(html, /data-ps="screen"[\s\S]*<\/head>/);
});

test('내장 템플릿 × 샘플 렌더링 — 문법 오류 · 빈 토큰 없음', async () => {
  const root = new URL('../', import.meta.url);
  const schema = JSON.parse(await readFile(new URL('schemas/portfolio.json', root), 'utf8'));
  const fields = schemaFields(schema);
  const { templates } = JSON.parse(await readFile(new URL('templates/index.json', root), 'utf8'));
  const { samples } = JSON.parse(await readFile(new URL('samples/index.json', root), 'utf8'));
  assert.ok(templates.length >= 3 && samples.length >= 3);
  for (const id of templates) {
    const meta = JSON.parse(await readFile(new URL(`templates/${id}/template.json`, root), 'utf8'));
    const tpl = await readFile(new URL(`templates/${id}/${meta.html}`, root), 'utf8');
    for (const s of samples) {
      const doc = JSON.parse(await readFile(new URL(`samples/${s.file}`, root), 'utf8'));
      const html = render(tpl, normalize(doc.data, fields));
      assert.ok(!/\{\{|\}\}/.test(html.replace(/<style[\s\S]*?<\/style>/g, '')), `${id} × ${s.id}: 남은 토큰`);
      assert.ok(html.includes(doc.data.name), `${id} × ${s.id}: 이름 누락`);
    }
  }
});
