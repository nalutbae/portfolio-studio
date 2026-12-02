// Portfolio Studio — 화면 라우팅과 각 화면(홈 · 문서 편집 · 템플릿 편집 · 가져오기)
import { h, $, debounce, uid, slug, download, timeAgo, toast, modal, confirmDialog, pickFile, copyText } from './ui.js';
import * as store from './store.js';
import * as reg from './registry.js';
import { renderDocument, defaultData, inferFields, parse, schemaFields } from './engine.js';
import { renderForm } from './form.js';
import { Preview } from './preview.js';
import { standaloneHTML, withBase } from './export.js';
import { templatePackage, templateFromPackage, documentPackage, documentFromPackage, shareLink, decodePayload } from './share.js';

const app = $('#app');
const STD = reg.STANDARD_SCHEMA;
let teardown = null;

const go = (hash) => { location.hash = hash; };
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);
const logo = () => h('a', { class: 'logo', href: '#/' }, h('span', { class: 'logo-mark' }), 'Portfolio', h('b', {}, 'Studio'));
const topbar = (left, right) => h('header', { class: 'topbar' }, h('div', { class: 'tb-left' }, left), h('div', { class: 'tb-right' }, right));

function fail(e) {
  console.error(e);
  toast(e?.message ?? String(e), 'error', 5000);
}

async function route() {
  try { await teardown?.(); } catch (e) { console.error(e); }
  teardown = null;
  const [path, query = ''] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(query);
  const [a, b] = path.split('/').filter(Boolean);
  document.body.dataset.view = a ?? 'home';
  try {
    if (a === 'doc' && b) return await viewEditor(b);
    if (a === 'new') return await createDoc(q.get('template'), q.get('sample'));
    if (a === 'template' && b === 'new') return await viewTemplateEditor(null, q.get('from'));
    if (a === 'template' && b) return await viewTemplateEditor(b);
    if (a === 'import') return await viewImport(q.get('t'));
    return await viewHome();
  } catch (e) { fail(e); }
}
window.addEventListener('hashchange', route);
route();

// ───────────────────────────── 홈 ─────────────────────────────
async function viewHome() {
  document.title = 'Portfolio Studio — 포트폴리오 · 이력서 만들기';
  const [templates, samples, docs, persistent] = await Promise.all([reg.allTemplates(), reg.samples(), store.docs.all(), store.isPersistent()]);
  docs.sort((x, y) => (y.updatedAt ?? 0) - (x.updatedAt ?? 0));
  const tplName = (id) => templates.find((t) => t.id === id)?.name ?? '알 수 없는 템플릿';

  const docCard = (d) => h('article', { class: 'card doc-card', onclick: () => go(`#/doc/${d.id}`) },
    h('div', { class: 'doc-icon' }, (d.data?.name || d.name || '?').slice(0, 1)),
    h('div', { class: 'card-main' }, h('h3', {}, d.name || '이름 없는 문서'), h('p', { class: 'muted' }, `${tplName(d.template)} · ${timeAgo(d.updatedAt)}`)),
    h('div', { class: 'card-tools', onclick: (e) => e.stopPropagation() },
      h('button', { class: 'icon-btn', title: '복제', 'aria-label': '복제', onclick: async () => { await duplicateDoc(d); route(); } }, '⧉'),
      h('button', { class: 'icon-btn', title: '파일로 내보내기', 'aria-label': '파일로 내보내기', onclick: () => exportDocFile(d) }, '⤓'),
      h('button', { class: 'icon-btn danger', title: '삭제', 'aria-label': '삭제', onclick: async () => {
        if (await confirmDialog(`“${d.name}” 문서를 삭제할까요? 되돌릴 수 없습니다.`, { okLabel: '삭제', danger: true })) { await store.docs.del(d.id); route(); }
      } }, '✕')));

  const tplCard = (t) => {
    const thumb = h('div', { class: 'thumb' });
    if (t.builtin) thumb.append(h('img', { src: t.thumb, alt: `${t.name} 미리보기`, loading: 'lazy', onerror: (e) => { e.target.remove(); miniPreview(thumb, t); } }));
    else miniPreview(thumb, t);
    return h('article', { class: 'card tpl-card' },
      thumb,
      h('div', { class: 'card-main' },
        h('div', { class: 'tpl-title' }, h('h3', {}, t.name), h('span', { class: `badge ${t.builtin ? '' : 'mine'}` }, t.builtin ? '기본' : '내 템플릿')),
        h('p', { class: 'muted clamp' }, t.description || ''),
        h('div', { class: 'tags' }, (t.tags ?? []).slice(0, 4).map((x) => h('span', {}, x)))),
      h('div', { class: 'card-actions' },
        btn('이 템플릿으로 시작', () => chooseContent(t, samples), 'primary sm'),
        t.builtin ? btn('복제해서 수정', () => go(`#/template/new?from=${t.id}`), 'sm')
          : [btn('편집', () => go(`#/template/${t.id}`), 'sm'), btn('공유', () => shareTemplate(t), 'sm'),
            h('button', { class: 'icon-btn danger', title: '삭제', 'aria-label': '삭제', onclick: async () => {
              if (await confirmDialog(`“${t.name}” 템플릿을 삭제할까요? 이 템플릿을 쓰는 문서는 기본 템플릿으로 열립니다.`, { okLabel: '삭제', danger: true })) { await store.templates.del(t.id); route(); }
            } }, '✕')]));
  };

  const sampleCard = (s) => h('article', { class: 'card sample-card' },
    h('img', { class: 'avatar', src: s.avatar, alt: '' }),
    h('div', { class: 'card-main' }, h('p', { class: 'eyebrow' }, s.title), h('h3', {}, s.person), h('p', { class: 'muted' }, s.role)),
    btn('이 샘플로 시작', async () => { const doc = await reg.loadSample(s.id); go(`#/new?template=${doc.template}&sample=${s.id}`); }, 'sm'));

  app.replaceChildren(
    topbar([logo()], [btn('템플릿 만들기', () => go('#/template/new'), 'ghost'), btn('파일 가져오기', importFile, 'ghost')]),
    h('main', { class: 'home' },
      persistent ? null : h('div', { class: 'notice' }, '이 브라우저에서는 저장소를 쓸 수 없어 새로고침하면 내용이 사라집니다. 작업한 문서는 파일로 내보내 두세요.'),
      h('section', { class: 'hero' },
        h('p', { class: 'eyebrow' }, '설치 · 가입 없이, 브라우저에서 바로'),
        h('h1', {}, '템플릿을 고르고, 내용을 채우고,', h('br'), h('em', {}, 'PDF로 완성'), '하는 포트폴리오'),
        h('p', { class: 'lead' }, '개발 · 디자인 · 마케팅 · 기획 — 직군에 상관없이 같은 형식으로 쓰고, 디자인은 클릭 한 번으로 바꿉니다. 마음에 드는 템플릿을 직접 만들어 링크로 공유할 수도 있습니다.'),
        h('div', { class: 'hero-actions' },
          btn('새 포트폴리오 만들기', () => chooseTemplateThenContent(templates, samples), 'primary lg'),
          btn('샘플 둘러보기', () => $('#samples').scrollIntoView({ behavior: 'smooth' }), 'lg'))),
      docs.length ? h('section', { class: 'block' }, h('div', { class: 'block-head' }, h('h2', {}, '내 문서'), h('p', { class: 'muted' }, '이 브라우저에 저장된 문서')),
        h('div', { class: 'grid docs' }, docs.map(docCard))) : null,
      h('section', { class: 'block' },
        h('div', { class: 'block-head' }, h('h2', {}, '템플릿'), h('p', { class: 'muted' }, '같은 내용을 어떤 디자인으로든 — 문서를 연 뒤에도 바꿀 수 있습니다.'),
          btn('+ 새 템플릿', () => go('#/template/new'), 'sm ghost')),
        h('div', { class: 'grid tpls' }, templates.map(tplCard))),
      h('section', { class: 'block', id: 'samples' },
        h('div', { class: 'block-head' }, h('h2', {}, '직군별 샘플'), h('p', { class: 'muted' }, '가상의 인물로 만든 예시 — 내 정보로 바꾸기만 하면 됩니다.')),
        h('div', { class: 'grid samples' }, samples.map(sampleCard))),
      h('footer', { class: 'site-foot' },
        h('p', {}, 'Portfolio Studio · 모든 문서와 템플릿은 이 브라우저(IndexedDB)에만 저장되며 서버로 전송되지 않습니다.'),
        h('p', {}, '샘플의 인물 · 회사 · 수치 · 수상 내역은 모두 가상입니다. 폰트: Pretendard, JetBrains Mono (SIL OFL 1.1)'))));
}

/** 갤러리 카드의 축소 미리보기 (내 템플릿 · 썸네일 없는 템플릿) */
function miniPreview(host, t) {
  const io = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    try {
      const tpl = await reg.getTemplate(t.id);
      const fields = await reg.fieldsOf(tpl);
      const data = tpl.schema === STD ? (await reg.loadSample('developer')).data : defaultData(fields, { sample: true });
      const p = new Preview(host, { mini: true });
      await p.show(renderDocument(tpl.html, data, fields));
    } catch { host.append(h('div', { class: 'thumb-fallback' }, t.name)); }
  });
  io.observe(host);
}

function chooseContent(t, samples) {
  let choice = 'blank';
  const opts = [{ id: 'blank', title: '빈 문서', sub: '내 정보로 처음부터 채웁니다' },
    ...(t.schema === STD || !t.fields ? samples.map((s) => ({ id: s.id, title: `${s.title} 샘플`, sub: `${s.person} · ${s.role}`, avatar: s.avatar })) : [])];
  const list = h('div', { class: 'choices' }, opts.map((o, i) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'content', value: o.id, checked: i === 0, onchange: () => { choice = o.id; } }),
    o.avatar ? h('img', { src: o.avatar, alt: '' }) : h('span', { class: 'choice-icon' }, '＋'),
    h('span', {}, h('b', {}, o.title), h('small', {}, o.sub)))));
  modal({
    title: `${t.name}로 시작`,
    body: h('div', {}, h('p', { class: 'muted' }, '어떤 내용으로 시작할까요? 샘플로 시작하면 구성을 보고 내 정보로 바꾸기 쉽습니다.'), list),
    actions: [{ label: '취소' }, { label: '시작하기', primary: true, onClick: () => go(`#/new?template=${t.id}&sample=${choice}`) }],
  });
}

function chooseTemplateThenContent(templates, samples) {
  const m = modal({
    title: '템플릿 선택',
    wide: true,
    body: h('div', { class: 'tpl-pick' }, templates.map((t) => h('button', { type: 'button', class: 'tpl-pick-item', onclick: () => { m.close(); chooseContent(t, samples); } },
      t.builtin ? h('img', { src: t.thumb, alt: '' }) : h('div', { class: 'thumb-fallback' }, t.name.slice(0, 2)),
      h('b', {}, t.name), h('small', {}, (t.tags ?? []).slice(0, 3).join(' · '))))),
  });
}

// ───────────────────────────── 문서 ─────────────────────────────
function blankData(fields) {
  const d = defaultData(fields);
  const sub = (key) => fields.find((f) => f.key === key)?.fields ?? [];
  if ('doc_label' in d) d.doc_label = `Portfolio ${new Date().getFullYear()}`;
  for (const key of ['experience', 'projects', 'skills']) if (Array.isArray(d[key])) d[key] = [defaultData(sub(key))];
  return d;
}

async function createDoc(tid, sid) {
  const tpl = await reg.getTemplate(tid || 'editorial-dark');
  const fields = await reg.fieldsOf(tpl);
  const std = tpl.schema === STD || !tpl.fields;
  let data;
  let name = '새 포트폴리오';
  if (sid && sid !== 'blank' && std) {
    const s = await reg.loadSample(sid);
    data = s.data;
    name = s.name;
  } else {
    data = std ? blankData(fields) : defaultData(fields, { sample: true });
  }
  const now = Date.now();
  const doc = { id: uid('d-'), name, template: tpl.id, schema: std ? STD : `custom:${tpl.id}`, data, createdAt: now, updatedAt: now };
  await store.docs.put(doc);
  location.replace(`#/doc/${doc.id}`);
}

async function duplicateDoc(d) {
  const now = Date.now();
  const copy = { ...structuredClone(d), id: uid('d-'), name: `${d.name} 사본`, createdAt: now, updatedAt: now };
  await store.docs.put(copy);
  toast('문서를 복제했습니다.');
  return copy;
}

function exportDocFile(d) {
  download(`${slug(d.name)}.portfolio.json`, JSON.stringify(documentPackage(d), null, 2), 'application/json');
}

async function viewEditor(id) {
  const doc = await store.docs.get(id);
  if (!doc) { toast('문서를 찾을 수 없습니다.', 'error'); location.replace('#/'); return; }
  let tpl = await reg.getTemplate(doc.template).catch(() => null);
  if (!tpl) {
    toast('템플릿을 찾을 수 없어 기본 템플릿으로 엽니다.', 'error');
    tpl = await reg.getTemplate('editorial-dark');
    doc.template = tpl.id;
  }
  let fields = await reg.fieldsOf(tpl);
  let groups = await reg.groupsOf(tpl);
  const all = await reg.allTemplates();
  const compatible = all.filter((t) => (doc.schema === STD ? (t.schema === STD || !t.fields) : t.id === doc.template));
  document.title = `${doc.name} — Portfolio Studio`;

  const status = h('span', { class: 'save-state' }, '저장됨');
  const warn = h('div', { class: 'warn-bar', hidden: true });
  const formEl = h('div', { class: 'form' });
  const host = h('div', { class: 'preview-host' });
  const tplSelect = h('select', { class: 'tpl-select', 'aria-label': '템플릿', onchange: (e) => switchTemplate(e.target.value) },
    compatible.map((t) => h('option', { value: t.id }, `${t.name}${t.builtin ? '' : ' · 내 템플릿'}`)));
  tplSelect.value = tpl.id;
  const nameInput = h('input', { class: 'doc-name', value: doc.name, 'aria-label': '문서 이름', oninput: (e) => { doc.name = e.target.value; dirty(); } });

  const menu = dropdown('더보기', [
    ['HTML 파일로 저장', async () => { await refresh.flush(); download(`${slug(doc.name)}.html`, await standaloneHTML(currentHTML), 'text/html'); }],
    ['새 탭에서 열기', async () => { await refresh.flush(); window.open(URL.createObjectURL(new Blob([withBase(currentHTML)], { type: 'text/html' })), '_blank', 'noopener'); }],
    ['문서 파일로 내보내기 (.json)', () => exportDocFile(doc)],
    ['문서 복제', async () => { const c = await duplicateDoc(doc); go(`#/doc/${c.id}`); }],
    ['이 템플릿 복제해서 수정', () => go(`#/template/new?from=${tpl.id}`)],
  ]);

  const main = h('main', { class: 'editor show-form' },
    h('aside', { class: 'pane-form' }, formEl),
    h('section', { class: 'pane-preview' }, warn, host));
  const tabs = h('div', { class: 'mobile-tabs' },
    btn('편집', () => { main.className = 'editor show-form'; }), btn('미리보기', () => { main.className = 'editor show-preview'; preview.fit(); }));

  app.replaceChildren(
    topbar([h('a', { class: 'back', href: '#/', 'aria-label': '홈으로' }, '←'), nameInput],
      [status, tplSelect, btn('PDF로 저장', printDoc, 'primary'), menu]),
    tabs, main);

  const preview = new Preview(host);
  let currentHTML = '';
  const save = debounce(async () => {
    doc.updatedAt = Date.now();
    try { await store.docs.put(doc); status.textContent = '저장됨'; status.classList.remove('dirty'); }
    catch (e) { status.textContent = '저장 실패'; fail(e); }
  }, 500);
  const refresh = debounce(async () => {
    try {
      currentHTML = renderDocument(tpl.html, doc.data, fields);
      showWarn(await preview.show(currentHTML));
    } catch (e) {
      warn.hidden = false;
      warn.className = 'warn-bar error';
      warn.replaceChildren(h('b', {}, '템플릿 오류'), ` ${e.message}`);
    }
  }, 300);
  const dirty = () => { status.textContent = '저장 중…'; status.classList.add('dirty'); save(); };
  const onChange = () => { dirty(); refresh(); };

  function showWarn(pages) {
    warn.hidden = !pages.length;
    warn.className = 'warn-bar';
    if (!pages.length) return;
    warn.replaceChildren(h('b', {}, '내용이 페이지를 넘칩니다'), ' — ',
      ...pages.map((n) => h('button', { class: 'link', onclick: () => preview.scrollToPage(n) }, `${n}쪽`)),
      h('span', { class: 'muted' }, ' · 글을 줄이거나 항목을 나눠 주세요. 넘친 부분은 PDF에서 잘립니다.'));
  }

  async function switchTemplate(newId) {
    tpl = await reg.getTemplate(newId);
    fields = await reg.fieldsOf(tpl);
    groups = await reg.groupsOf(tpl);
    doc.template = tpl.id;
    renderForm(formEl, groups, doc.data, onChange, { accent: tpl.accent });
    dirty();
    await refresh.flush();
    toast(`${tpl.name} 디자인으로 바꿨습니다.`);
  }

  async function printDoc() {
    await refresh.flush();
    if (!localStorage.getItem('ps-print-tip')) {
      toast('인쇄 창에서 대상을 “PDF로 저장”으로 선택하세요. (여백: 없음 · 배경 그래픽: 켜기)', 'info', 6000);
      try { localStorage.setItem('ps-print-tip', '1'); } catch { /* 무시 */ }
    }
    preview.print();
  }

  renderForm(formEl, groups, doc.data, onChange, { accent: tpl.accent });
  await refresh.flush();
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save.flush(); } if ((e.ctrlKey || e.metaKey) && e.key === 'p') { e.preventDefault(); printDoc(); } };
  document.addEventListener('keydown', onKey);
  teardown = async () => { document.removeEventListener('keydown', onKey); await save.flush(); preview.destroy(); };
}

function dropdown(label, items) {
  const root = h('div', { class: 'dropdown' });
  const panel = h('div', { class: 'dropdown-panel', role: 'menu', hidden: true }, items.map(([text, fn]) =>
    h('button', { type: 'button', role: 'menuitem', onclick: async () => { panel.hidden = true; try { await fn(); } catch (e) { fail(e); } } }, text)));
  const toggle = btn(`${label} ▾`, (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; });
  const close = () => { if (!root.isConnected) document.removeEventListener('click', close); panel.hidden = true; };
  document.addEventListener('click', close);
  root.append(toggle, panel);
  return root;
}

// ───────────────────────────── 템플릿 편집기 ─────────────────────────────
async function viewTemplateEditor(id, fromId) {
  let tpl;
  let isNew = false;
  const now = Date.now();
  if (id) {
    tpl = await store.templates.get(id);
    if (!tpl) {
      if ((await reg.builtinTemplates()).some((t) => t.id === id)) { location.replace(`#/template/new?from=${id}`); return; }
      toast('템플릿을 찾을 수 없습니다.', 'error'); location.replace('#/'); return;
    }
  } else if (fromId) {
    const src = await reg.getTemplate(fromId);
    tpl = { id: uid('u-'), name: `${src.name} 사본`, description: src.description ?? '', author: '', version: '1.0.0', tags: [...(src.tags ?? [])],
      schema: src.schema ?? 'custom', fields: src.fields ? structuredClone(src.fields) : undefined, accent: src.accent, layout: src.layout, html: src.html, origin: 'created' };
    isNew = true;
  } else {
    tpl = { id: uid('u-'), name: '새 템플릿', description: '', author: '', version: '1.0.0', tags: [], schema: STD, accent: '#2563eb', html: await reg.starterHTML(), origin: 'created' };
    isNew = true;
  }
  document.title = `${tpl.name} — 템플릿 편집`;
  const schema = await reg.loadSchema();
  const samples = await reg.samples();
  let sampleId = 'developer';
  let unsaved = isNew;

  const status = h('span', { class: 'save-state' }, isNew ? '저장 안 됨' : '저장됨');
  const errBar = h('div', { class: 'warn-bar', hidden: true });
  const host = h('div', { class: 'preview-host' });
  const preview = new Preview(host);
  const code = h('textarea', { class: 'code-editor', spellcheck: false, value: tpl.html, 'aria-label': '템플릿 HTML', oninput: () => { tpl.html = code.value; changed(); }, onkeydown: tabKey });
  const lineInfo = h('span', { class: 'muted' });
  const sampleSelect = h('select', { 'aria-label': '미리보기 데이터', onchange: (e) => { sampleId = e.target.value; refresh(); } },
    samples.map((s) => h('option', { value: s.id }, `미리보기: ${s.title} 샘플`)));
  sampleSelect.value = sampleId;
  const nameInput = h('input', { class: 'doc-name', value: tpl.name, 'aria-label': '템플릿 이름', oninput: (e) => { tpl.name = e.target.value; changed(false); } });

  const fieldsPane = h('div', { class: 'pane-scroll' });
  const infoPane = h('div', { class: 'pane-scroll' });
  const htmlPane = h('div', { class: 'code-wrap' }, code, h('div', { class: 'code-foot' }, lineInfo, h('span', { class: 'muted' }, 'Tab = 들여쓰기 · Ctrl+S = 저장')));
  const panes = { html: htmlPane, fields: fieldsPane, info: infoPane };
  const tabBtns = {};
  const left = h('div', { class: 'tpl-left' });
  const showTab = (k) => { left.replaceChildren(tabBar, panes[k]); Object.entries(tabBtns).forEach(([n, b]) => b.classList.toggle('on', n === k)); };
  const tabBar = h('div', { class: 'tabs' }, [['html', 'HTML'], ['fields', '필드'], ['info', '정보']].map(([k, l]) => (tabBtns[k] = btn(l, () => showTab(k)))));

  const main = h('main', { class: 'tpl-editor show-form' }, h('aside', { class: 'pane-form' }, left), h('section', { class: 'pane-preview' }, errBar, host));
  app.replaceChildren(
    topbar([h('a', { class: 'back', href: '#/', 'aria-label': '홈으로', onclick: guardLeave }, '←'), nameInput],
      [status, sampleSelect, btn('저장', save, 'primary'), dropdown('공유', [
        ['공유 링크 복사', () => shareTemplate(tpl)],
        ['템플릿 파일로 내보내기 (.json)', () => download(`${slug(tpl.name)}.template.json`, JSON.stringify(templatePackage(tpl), null, 2), 'application/json')],
        ['이 템플릿으로 문서 만들기', async () => { await save(); go(`#/new?template=${tpl.id}&sample=${tpl.schema === STD ? sampleId : 'blank'}`); }],
      ])]),
    h('div', { class: 'mobile-tabs' }, btn('코드', () => { main.className = 'tpl-editor show-form'; }), btn('미리보기', () => { main.className = 'tpl-editor show-preview'; preview.fit(); })),
    main);

  const insert = (text) => {
    showTab('html');
    const { selectionStart: s, selectionEnd: e } = code;
    code.setRangeText(text, s, e, 'end');
    code.focus();
    tpl.html = code.value;
    changed();
  };

  function paintFields() {
    const std = tpl.schema === STD;
    const toggle = h('div', { class: 'seg' },
      h('label', {}, h('input', { type: 'radio', name: 'schema', checked: std, onchange: () => { tpl.schema = STD; delete tpl.fields; paintFields(); changed(); } }), '표준 포트폴리오 필드'),
      h('label', {}, h('input', { type: 'radio', name: 'schema', checked: !std, onchange: () => { tpl.schema = 'custom'; tpl.fields ??= inferFieldsSafe(); paintFields(); changed(); } }), '직접 정의'));
    const intro = std
      ? h('p', { class: 'hint' }, '표준 필드를 쓰면 기존 문서를 이 템플릿으로 바로 바꿔 볼 수 있습니다. 아래 토큰을 누르면 HTML 커서 위치에 들어갑니다.')
      : h('p', { class: 'hint' }, '이 템플릿만의 필드를 JSON으로 정의합니다. HTML에 쓴 토큰으로 초안을 만든 뒤 라벨 · 타입을 고치세요. 타입: text · richtext · lines · tags · url · image · color · html · list');
    const body = std ? fieldReference(schema, insert) : customFieldsEditor();
    fieldsPane.replaceChildren(toggle, intro, body, syntaxHelp(insert));
  }

  function inferFieldsSafe() { try { return inferFields(tpl.html); } catch { return []; } }

  function customFieldsEditor() {
    const ta = h('textarea', { class: 'code-editor small', spellcheck: false, value: JSON.stringify(tpl.fields ?? [], null, 2) });
    const msg = h('p', { class: 'hint' });
    ta.addEventListener('input', () => {
      try { const v = JSON.parse(ta.value); if (!Array.isArray(v)) throw new Error('배열([...])이어야 합니다'); tpl.fields = v; msg.textContent = '✓ 올바른 필드 정의'; msg.className = 'hint ok'; changed(); }
      catch (e) { msg.textContent = `JSON 오류: ${e.message}`; msg.className = 'hint error'; }
    });
    const gen = btn('HTML 토큰에서 다시 만들기', () => {
      const inferred = inferFieldsSafe();
      const prev = new Map((tpl.fields ?? []).map((f) => [f.key, f]));
      tpl.fields = inferred.map((f) => prev.get(f.key) ?? f);
      ta.value = JSON.stringify(tpl.fields, null, 2);
      msg.textContent = `필드 ${tpl.fields.length}개 — 기존 라벨 · 타입은 유지했습니다.`; msg.className = 'hint ok';
      changed();
    }, 'sm');
    return h('div', { class: 'custom-fields' }, gen, ta, msg);
  }

  function paintInfo() {
    const inp = (label, key, attrs = {}) => h('div', { class: 'field' }, h('label', {}, label),
      h('input', { value: Array.isArray(tpl[key]) ? tpl[key].join(', ') : (tpl[key] ?? ''), ...attrs,
        oninput: (e) => { tpl[key] = key === 'tags' ? e.target.value.split(',').map((s) => s.trim()).filter(Boolean) : e.target.value; changed(key === 'accent'); } }));
    const layoutSel = h('select', { onchange: (e) => { tpl.layout = e.target.value === 'flow' ? 'flow' : undefined; changed(false); } },
      h('option', { value: 'pages' }, '고정 페이지 (.page = A4 한 장)'), h('option', { value: 'flow' }, '흐르는 문서 (인쇄 시 자동 분할)'));
    layoutSel.value = tpl.layout === 'flow' ? 'flow' : 'pages';
    infoPane.replaceChildren(
      inp('템플릿 이름', 'name'),
      h('div', { class: 'field' }, h('label', {}, '설명'), h('textarea', { rows: 3, value: tpl.description ?? '', oninput: (e) => { tpl.description = e.target.value; changed(false); } })),
      inp('만든 사람', 'author', { placeholder: '이름 또는 팀' }),
      inp('버전', 'version', { placeholder: '1.0.0' }),
      inp('태그 (쉼표로 구분)', 'tags', { placeholder: '다크, 미니멀, 디자인' }),
      inp('기본 강조 색상', 'accent', { placeholder: '#2563eb' }),
      h('div', { class: 'field' }, h('label', {}, '레이아웃'), layoutSel),
      h('p', { class: 'hint' }, `템플릿 ID: ${tpl.id}`));
  }

  async function previewData() {
    if (tpl.schema === STD) return { data: (await reg.loadSample(sampleId)).data, fields: schemaFields(schema) };
    const fields = tpl.fields ?? [];
    return { data: defaultData(fields, { sample: true }), fields };
  }

  const refresh = debounce(async () => {
    try {
      parse(tpl.html);
      const { data, fields } = await previewData();
      const over = await preview.show(renderDocument(tpl.html, data, fields));
      errBar.hidden = !over.length;
      errBar.className = 'warn-bar';
      if (over.length) errBar.replaceChildren(h('b', {}, '넘친 페이지'), ` ${over.map((n) => `${n}쪽`).join(', ')} — 샘플 내용 기준입니다.`);
    } catch (e) {
      errBar.hidden = false;
      errBar.className = 'warn-bar error';
      errBar.replaceChildren(h('b', {}, '문법 오류'), ` ${e.message}`);
    }
  }, 450);

  function changed(rerender = true) {
    unsaved = true;
    status.textContent = '저장 안 됨';
    status.classList.add('dirty');
    lineInfo.textContent = `${tpl.html.split('\n').length}줄 · ${(tpl.html.length / 1024).toFixed(1)}KB`;
    if (rerender) refresh();
  }

  async function save() {
    try { parse(tpl.html); } catch (e) { toast(`저장 전에 문법 오류를 고쳐 주세요: ${e.message}`, 'error', 5000); return; }
    tpl.updatedAt = Date.now();
    tpl.createdAt ??= now;
    await store.templates.put(structuredClone(tpl));
    unsaved = false;
    status.textContent = '저장됨';
    status.classList.remove('dirty');
    if (isNew) { history.replaceState(null, '', `#/template/${tpl.id}`); isNew = false; }
    toast('내 템플릿에 저장했습니다.');
  }

  function guardLeave(e) {
    if (unsaved && !window.confirm('저장하지 않은 변경 사항이 있습니다. 나갈까요?')) e.preventDefault();
  }
  const beforeUnload = (e) => { if (unsaved) { e.preventDefault(); e.returnValue = ''; } };
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } };
  window.addEventListener('beforeunload', beforeUnload);
  document.addEventListener('keydown', onKey);
  teardown = () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('keydown', onKey); preview.destroy(); };

  paintFields();
  paintInfo();
  showTab('html');
  lineInfo.textContent = `${tpl.html.split('\n').length}줄 · ${(tpl.html.length / 1024).toFixed(1)}KB`;
  await refresh.flush();
}

function tabKey(e) {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  e.target.setRangeText('  ', e.target.selectionStart, e.target.selectionEnd, 'end');
  e.target.dispatchEvent(new Event('input'));
}

function fieldReference(schema, insert) {
  const token = (key, label, type) => h('button', { type: 'button', class: 'token', title: `${label} (${type})`, onclick: () => insert(`{{${key}}}`) },
    h('code', {}, `{{${key}}}`), h('span', {}, label));
  const loop = (f) => {
    const inner = f.fields.map((sf) => (sf.type === 'lines' || sf.type === 'tags' ? `  {{#${sf.key}}}<li>{{.}}</li>{{/${sf.key}}}` : sf.type === 'list' ? `  {{#${sf.key}}}…{{/${sf.key}}}` : `  {{${sf.key}}}`)).join('\n');
    return `{{#${f.key}}}\n${inner}\n{{/${f.key}}}`;
  };
  return h('div', { class: 'ref' }, schema.groups.map((g) => h('section', {}, h('h4', {}, g.title),
    g.fields.map((f) => f.type === 'list'
      ? h('div', { class: 'ref-list' },
        h('button', { type: 'button', class: 'token loop', onclick: () => insert(loop(f)) }, h('code', {}, `{{#${f.key}}} … {{/${f.key}}}`), h('span', {}, `${f.label} 반복`)),
        h('div', { class: 'ref-sub' }, f.fields.map((sf) => token(sf.key, sf.label, sf.type))))
      : token(f.key, f.label, f.type)))));
}

function syntaxHelp(insert) {
  const row = (code, text) => h('li', {}, h('button', { type: 'button', class: 'token', onclick: () => insert(code) }, h('code', {}, code)), h('span', {}, text));
  return h('details', { class: 'syntax' }, h('summary', {}, '문법 도움말'),
    h('ul', {},
      row('{{name|이름 없음}}', '값이 비면 | 뒤의 기본값'),
      row('{{#avatar}}<img src="{{avatar}}">{{/avatar}}', '값이 있을 때만 출력'),
      row('{{^projects}}프로젝트가 없습니다{{/projects}}', '비었을 때만 출력'),
      row('{{@num}}', '반복 중 번호 01, 02 …'),
      row('{{#@first}}<ul>{{/@first}}', '첫 항목에서만 (목록 감싸기)'),
      row('{{website_label}}', 'URL 필드는 _label 로 https:// 없는 표시용 값'),
      row('<section class="page">…</section>', 'A4 한 장 = .page (넘침 검사 대상)'),
      row('<link rel="stylesheet" href="fonts/fonts.css">', '기본 폰트 Pretendard · JetBrains Mono')),
    h('p', { class: 'hint' }, '보안을 위해 템플릿 안의 <script>는 실행되지 않습니다. CSS만으로 디자인하세요. ',
      h('a', { href: 'docs/TEMPLATE_GUIDE.md', target: '_blank', rel: 'noopener' }, '템플릿 제작 가이드 열기')));
}

async function shareTemplate(t) {
  const tpl = t.html ? t : await reg.getTemplate(t.id);
  const link = await shareLink(tpl);
  const ok = await copyText(link);
  modal({
    title: '템플릿 공유',
    body: h('div', {},
      h('p', { class: 'muted' }, ok ? '공유 링크를 복사했습니다. 받는 사람이 링크를 열면 미리보기를 보고 내 템플릿에 추가할 수 있습니다.' : '아래 링크를 복사해 공유하세요.'),
      h('textarea', { class: 'code-editor small', readonly: true, rows: 4, value: link, onfocus: (e) => e.target.select() }),
      h('p', { class: 'hint' }, `링크 길이 ${link.length.toLocaleString()}자 — 템플릿 내용이 링크 안에 압축되어 있어 서버에 저장되지 않습니다.${link.length > 30000 ? ' 메신저에 따라 긴 링크가 잘릴 수 있으니 파일로 공유하는 것을 권장합니다.' : ''}`)),
    actions: [
      { label: '파일로 내보내기', onClick: () => download(`${slug(tpl.name)}.template.json`, JSON.stringify(templatePackage(tpl), null, 2), 'application/json') },
      { label: '닫기', primary: true },
    ],
  });
}

// ───────────────────────────── 가져오기 ─────────────────────────────
async function importFile() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  try {
    const pkg = JSON.parse(await file.text());
    if (pkg.format?.startsWith('portfolio-studio/template')) {
      const tpl = templateFromPackage(pkg);
      await store.templates.put(tpl);
      toast(`“${tpl.name}” 템플릿을 추가했습니다.`);
      route();
    } else if (pkg.format?.startsWith('portfolio-studio/document')) {
      const doc = documentFromPackage(pkg);
      if (!(await reg.getTemplate(doc.template).catch(() => null))) doc.template = 'editorial-dark';
      await store.docs.put(doc);
      toast(`“${doc.name}” 문서를 가져왔습니다.`);
      go(`#/doc/${doc.id}`);
    } else {
      throw new Error('Portfolio Studio에서 내보낸 템플릿 또는 문서 파일이 아닙니다.');
    }
  } catch (e) { fail(e); }
}

async function viewImport(param) {
  if (!param) { location.replace('#/'); return; }
  let tpl;
  try { tpl = templateFromPackage(await decodePayload(param)); } catch (e) {
    app.replaceChildren(topbar([logo()], []), h('main', { class: 'center-msg' }, h('h1', {}, '링크를 열 수 없습니다'), h('p', { class: 'muted' }, e.message), btn('홈으로', () => go('#/'), 'primary')));
    return;
  }
  document.title = `${tpl.name} — 템플릿 가져오기`;
  const host = h('div', { class: 'preview-host' });
  const add = async (start) => {
    await store.templates.put(tpl);
    toast(`“${tpl.name}” 템플릿을 추가했습니다.`);
    history.replaceState(null, '', '#/');
    if (start) go(`#/new?template=${tpl.id}&sample=${tpl.schema === STD ? 'designer' : 'blank'}`); else route();
  };
  app.replaceChildren(
    topbar([logo()], []),
    h('main', { class: 'import' },
      h('aside', { class: 'import-info' },
        h('p', { class: 'eyebrow' }, '공유받은 템플릿'),
        h('h1', {}, tpl.name),
        tpl.author ? h('p', { class: 'muted' }, `만든 사람 · ${tpl.author}`) : null,
        h('p', {}, tpl.description || ''),
        h('div', { class: 'tags' }, (tpl.tags ?? []).map((x) => h('span', {}, x))),
        h('ul', { class: 'facts' },
          h('li', {}, h('b', {}, '필드'), tpl.schema === STD ? '표준 포트폴리오 (기존 문서와 호환)' : `직접 정의 ${tpl.fields?.length ?? 0}개`),
          h('li', {}, h('b', {}, '버전'), tpl.version ?? '-'),
          h('li', {}, h('b', {}, '보안'), '스크립트는 실행되지 않습니다')),
        h('div', { class: 'stack' }, btn('내 템플릿에 추가', () => add(false), 'primary'), btn('추가하고 바로 시작', () => add(true)), btn('취소', () => go('#/'), 'ghost'))),
      h('section', { class: 'pane-preview' }, host)));
  const preview = new Preview(host);
  teardown = () => preview.destroy();
  const fields = await reg.fieldsOf(tpl);
  const data = tpl.schema === STD ? (await reg.loadSample('designer')).data : defaultData(fields, { sample: true });
  await preview.show(renderDocument(tpl.html, data, fields));
}
