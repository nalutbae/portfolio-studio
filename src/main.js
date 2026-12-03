// Portfolio Studio — 화면 라우팅과 각 화면(홈 · 문서 편집 · 템플릿 편집 · 가져오기)
import { h, $, debounce, uid, slug, download, timeAgo, toast, modal, closeAllModals, confirmDialog, pickFile, copyText } from './ui.js';
import * as store from './store.js';
import * as repo from './repo.js';
import * as cloud from './cloud.js';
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
const iconBtn = (label, title, fn, cls = '') => h('button', {
  type: 'button', class: `icon-btn ${cls}`, title, 'aria-label': title,
  onclick: async () => { try { await fn(); } catch (e) { fail(e); } },
}, label);
const logo = () => h('a', { class: 'logo', href: '#/' }, h('span', { class: 'logo-mark' }), 'Portfolio', h('b', {}, 'Studio'));
const topbar = (left, right) => h('header', { class: 'topbar' }, h('div', { class: 'tb-left' }, left), h('div', { class: 'tb-right' }, right));
const loading = (text) => app.replaceChildren(h('div', { class: 'boot' }, text));

function fail(e) {
  console.error(e);
  toast(e?.message ?? String(e), 'error', 5000);
}

const LOGIN_ERRORS = {
  cancelled: ['카카오 로그인을 취소했습니다.', 'info'],
  state: ['로그인 요청이 만료되었거나 올바르지 않습니다. 다시 시도해 주세요.', 'error'],
  config: ['서버에 로그인 설정이 완료되지 않았습니다. 관리자에게 문의해 주세요.', 'error'],
  kakao: ['카카오 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error'],
};

/** 카카오 로그인에서 돌아온 결과(#/...?login=1 · login_error=...)를 알리고 주소에서 지움 */
function loginResult(path, q) {
  if (!q.has('login') && !q.has('login_error')) return;
  const err = q.get('login_error');
  if (err) {
    const [msg, kind] = LOGIN_ERRORS[err] ?? ['로그인하지 못했습니다.', 'error'];
    toast(msg, kind, 5000);
  } else if (cloud.session.user) {
    toast(`${cloud.session.user.nickname}님, 로그인했습니다. 이제 문서가 내 계정에 저장됩니다.`, 'info', 4000);
  }
  q.delete('login');
  q.delete('login_error');
  const rest = q.toString();
  history.replaceState(null, '', `#${path}${rest ? `?${rest}` : ''}`);
}

async function route() {
  try { await teardown?.(); } catch (e) { console.error(e); }
  teardown = null;
  closeAllModals();
  const [path, query = ''] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(query);
  loginResult(path, q);
  const [a, b] = path.split('/').filter(Boolean);
  document.body.dataset.view = a ?? 'home';
  try {
    if (a === 'doc' && b) return await viewEditor(b);
    if (a === 'new') return await createDoc(q.get('template'), q.get('sample'), q.get('from'));
    if (a === 'template' && b === 'new') return await viewTemplateEditor(null, q.get('from'));
    if (a === 'template' && b) return await viewTemplateEditor(b);
    if (a === 'import') return await viewImport(q.get('t'));
    return await viewHome();
  } catch (e) { fail(e); }
}
window.addEventListener('hashchange', route);
cloud.loadSession().finally(route);

// ───────────────────────────── 계정 ─────────────────────────────
const KAKAO_SYMBOL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3.2C6.37 3.2 1.8 6.79 1.8 11.2c0 2.85 1.9 5.35 4.77 6.77l-.97 3.56a.37.37 0 0 0 .56.41l4.24-2.8c.52.06 1.05.09 1.6.09 5.63 0 10.2-3.59 10.2-8.03S17.63 3.2 12 3.2Z"/></svg>';

function kakaoButton(cls = '') {
  return h('button', { type: 'button', class: `btn kakao ${cls}`, onclick: () => cloud.startKakaoLogin(location.hash || '#/') },
    h('span', { class: 'kakao-symbol', html: KAKAO_SYMBOL }), '카카오 로그인');
}

/** 서버에 설정된 로그인 버튼들 (카카오 · 로컬 개발용) */
function loginButtons(cls = '') {
  const p = cloud.session.providers;
  return [p.kakao ? kakaoButton(cls) : null, p.dev ? btn('개발용 로그인', devLoginDialog, `${cls} ghost`) : null];
}

function avatar(u, cls = 'avatar-sm') {
  return u.image
    ? h('img', { class: cls, src: u.image, alt: '', referrerpolicy: 'no-referrer' })
    : h('span', { class: `${cls} initial` }, (u.nickname || '?').slice(0, 1));
}

function accountArea() {
  if (!cloud.session.available) return null;
  const u = cloud.session.user;
  if (!u) return loginButtons();
  return dropdown(h('span', { class: 'acct' }, avatar(u), h('span', { class: 'acct-name' }, u.nickname)), [
    [`${u.provider === 'kakao' ? '카카오' : '개발용'} 계정으로 로그인됨`],
    ['로그아웃', doLogout],
    ['회원 탈퇴 · 계정 데이터 삭제', doDeleteAccount, 'danger'],
  ]);
}

/** 로그인이 필요한 기능에서 띄우는 안내 */
function loginPrompt(title, text) {
  if (!cloud.loginAvailable()) {
    modal({ title, body: h('p', { class: 'muted' }, '이 사이트에는 로그인 기능이 설정되어 있지 않습니다. 문서는 이 브라우저에 저장되며, “문서 파일로 내보내기”로 백업할 수 있습니다.'), actions: [{ label: '닫기', primary: true }] });
    return;
  }
  modal({ title, body: h('div', { class: 'stack' }, h('p', { class: 'muted' }, text), h('div', { class: 'login-row' }, loginButtons())), actions: [{ label: '닫기' }] });
}

function devLoginDialog() {
  const input = h('input', { value: '테스트 사용자', maxlength: 40, 'aria-label': '닉네임' });
  modal({
    title: '개발용 로그인',
    body: h('div', { class: 'field' },
      h('p', { class: 'muted' }, '로컬 개발 서버(npm run dev)에서만 보이는 로그인입니다. 카카오 앱 설정 없이 계정 저장 · 버전 기록을 시험할 수 있고, 닉네임이 같으면 같은 계정입니다.'),
      h('label', {}, '닉네임'), input),
    actions: [{ label: '취소' }, {
      label: '로그인', primary: true, onClick: async () => {
        try {
          const u = await cloud.devLogin(input.value);
          toast(`${u.nickname}님으로 로그인했습니다.`);
          route();
        } catch (e) { fail(e); return true; }
      },
    }],
  });
}

async function doLogout() {
  await cloud.logout();
  toast('로그아웃했습니다. 계정의 문서는 다시 로그인하면 볼 수 있습니다.');
  route();
}

async function doDeleteAccount() {
  const ok = await confirmDialog('계정을 삭제하면 계정에 저장된 문서 · 내 템플릿 · 버전 기록 · 이미지가 모두 지워지고 되돌릴 수 없습니다. 필요한 문서는 먼저 “파일로 내보내기”로 백업하세요. (이 브라우저에만 저장된 문서는 지워지지 않습니다.)', { okLabel: '계정 삭제', danger: true });
  if (!ok) return;
  await cloud.deleteAccount();
  toast('계정과 계정에 저장된 데이터를 모두 삭제했습니다.');
  route();
}

async function migrateAll() {
  let last = 0;
  const { docs, templates } = await repo.moveAllToCloud((n, total) => {
    if (Date.now() - last > 600) { last = Date.now(); toast(`계정으로 옮기는 중… ${n} / ${total}`, 'info', 1200); }
  });
  toast(`문서 ${docs}개 · 내 템플릿 ${templates}개를 계정으로 옮겼습니다.`);
  route();
}

// ───────────────────────────── 홈 ─────────────────────────────
async function viewHome() {
  document.title = 'Portfolio Studio — 포트폴리오 · 이력서 만들기';
  const [templates, samples, lists, persistent] = await Promise.all([reg.allTemplates(), reg.samples(), repo.docs.list(), store.isPersistent()]);
  if (lists.error?.status === 401) return viewHome(); // 세션 만료 → 로그아웃 상태로 다시 그림
  const user = cloud.session.user;
  const myDocs = [...lists.cloud, ...lists.local];
  const localTpls = templates.filter((t) => t.where === 'local');
  const tplName = (id) => templates.find((t) => t.id === id)?.name ?? '알 수 없는 템플릿';

  const docCard = (d) => h('article', { class: 'card doc-card', onclick: () => go(`#/doc/${d.id}`) },
    h('div', { class: 'doc-icon' }, (d.person || d.name || '?').slice(0, 1)),
    h('div', { class: 'card-main' }, h('h3', {}, d.name || '이름 없는 문서'), h('p', { class: 'muted' }, `${tplName(d.template)} · ${timeAgo(d.updatedAt)}`)),
    h('div', { class: 'card-tools', onclick: (e) => e.stopPropagation() },
      user && d.where === 'local' ? iconBtn('☁', '계정으로 옮기기', async () => {
        const found = await repo.docs.get(d.id, 'local');
        if (found) await repo.docs.moveToCloud(found.doc);
        toast(`“${d.name}” 문서를 계정으로 옮겼습니다.`);
        route();
      }) : null,
      iconBtn('⧉', '복제', async () => { await duplicateDoc(d); route(); }),
      iconBtn('⤓', '파일로 내보내기', () => exportDocFile(d)),
      iconBtn('✕', '삭제', async () => {
        const msg = d.where === 'cloud'
          ? `“${d.name}” 문서를 계정에서 삭제할까요? 버전 기록도 함께 지워지며 되돌릴 수 없습니다.`
          : `“${d.name}” 문서를 삭제할까요? 되돌릴 수 없습니다.`;
        if (await confirmDialog(msg, { okLabel: '삭제', danger: true })) { await repo.docs.del(d.id, d.where); route(); }
      }, 'danger')));

  const tplCard = (t) => {
    const thumb = h('div', { class: 'thumb' });
    if (t.builtin) thumb.append(h('img', { src: t.thumb, alt: `${t.name} 미리보기`, loading: 'lazy', onerror: (e) => { e.target.remove(); miniPreview(thumb, t); } }));
    else miniPreview(thumb, t);
    const badge = t.builtin ? '기본' : user && t.where === 'local' ? '이 브라우저' : '내 템플릿';
    return h('article', { class: 'card tpl-card' },
      thumb,
      h('div', { class: 'card-main' },
        h('div', { class: 'tpl-title' }, h('h3', {}, t.name), h('span', { class: `badge ${t.builtin ? '' : 'mine'}` }, badge)),
        h('p', { class: 'muted clamp' }, t.description || ''),
        h('div', { class: 'tags' }, (t.tags ?? []).slice(0, 4).map((x) => h('span', {}, x)))),
      h('div', { class: 'card-actions' },
        btn('이 템플릿으로 시작', () => chooseContent(t, samples, myDocs), 'primary sm'),
        t.builtin ? btn('복제해서 수정', () => go(`#/template/new?from=${t.id}`), 'sm')
          : [btn('편집', () => go(`#/template/${t.id}`), 'sm'), btn('공유', () => shareTemplate(t).catch(fail), 'sm'),
            iconBtn('✕', '삭제', async () => {
              if (await confirmDialog(`“${t.name}” 템플릿을 삭제할까요? 이 템플릿을 쓰는 문서는 기본 템플릿으로 열립니다.`, { okLabel: '삭제', danger: true })) { await repo.templates.del(t); route(); }
            }, 'danger')]));
  };

  const sampleCard = (s) => h('article', { class: 'card sample-card' },
    h('img', { class: 'avatar', src: s.avatar, alt: '' }),
    h('div', { class: 'card-main' }, h('p', { class: 'eyebrow' }, s.title), h('h3', {}, s.person), h('p', { class: 'muted' }, s.role)),
    btn('이 샘플로 시작', async () => { const doc = await reg.loadSample(s.id); go(`#/new?template=${doc.template}&sample=${s.id}`); }, 'sm'));

  const section = (title, sub, ...content) => h('section', { class: 'block' }, h('div', { class: 'block-head' }, h('h2', {}, title), h('p', { class: 'muted' }, sub)), content);

  let docSections;
  if (user) {
    const localCount = lists.local.length + localTpls.length;
    docSections = [
      localCount ? h('div', { class: 'notice info' },
        h('span', {}, `로그인 전에 이 브라우저에서 만든 ${[lists.local.length ? `문서 ${lists.local.length}개` : '', localTpls.length ? `내 템플릿 ${localTpls.length}개` : ''].filter(Boolean).join(' · ')}가 있습니다. 계정으로 옮기면 다른 기기에서도 이어서 작성하고 버전 기록을 남길 수 있습니다.`),
        btn('모두 계정으로 옮기기', () => migrateAll().catch((e) => { fail(e); route(); }), 'sm primary')) : null,
      section('내 문서', `${user.nickname}님의 계정에 저장된 문서 · 어느 기기에서든 이어서 작성`,
        lists.error ? h('div', { class: 'notice' }, `계정의 문서를 불러오지 못했습니다: ${lists.error.message} `, h('button', { class: 'link', onclick: route }, '다시 시도'))
          : lists.cloud.length ? h('div', { class: 'grid docs' }, lists.cloud.map(docCard))
            : h('div', { class: 'empty' }, '아직 계정에 저장된 문서가 없습니다. 새 포트폴리오를 만들면 자동으로 계정에 저장되고, 여러 개를 만들어 관리할 수 있습니다.')),
      lists.local.length ? section('이 브라우저에만 있는 문서', '로그인 전에 만든 문서 — ☁ 버튼으로 하나씩 계정에 옮길 수도 있습니다',
        h('div', { class: 'grid docs' }, lists.local.map(docCard))) : null,
    ];
  } else {
    docSections = [
      lists.local.length ? section('내 문서', '이 브라우저에 저장된 문서', h('div', { class: 'grid docs' }, lists.local.map(docCard))) : null,
      cloud.loginAvailable() ? h('section', { class: 'login-cta' },
        h('div', {},
          h('h3', {}, '로그인하고 어디서든 이어서 작성하세요'),
          h('ul', { class: 'cta-points' },
            h('li', {}, '작성한 문서를 내 계정에 자동 저장'),
            h('li', {}, '포트폴리오 · 이력서를 여러 개 만들어 한곳에서 관리'),
            h('li', {}, '버전 기록으로 예전 내용 불러오기 · 복원'),
            h('li', {}, '예전에 쓴 이력을 새 디자인 문서로 불러오기'))),
        h('div', { class: 'login-row' }, loginButtons('lg'))) : null,
    ];
  }

  app.replaceChildren(
    topbar([logo()], [btn('템플릿 만들기', () => go('#/template/new'), 'ghost hide-sm'), btn('파일 가져오기', importFile, 'ghost'), accountArea()]),
    h('main', { class: 'home' },
      persistent || user ? null : h('div', { class: 'notice' }, '이 브라우저에서는 저장소를 쓸 수 없어 새로고침하면 내용이 사라집니다. 작업한 문서는 파일로 내보내 두세요.'),
      h('section', { class: 'hero' },
        h('p', { class: 'eyebrow' }, user ? `${user.nickname}님, 반가워요 — 문서는 내 계정에 저장됩니다` : '설치 · 가입 없이, 브라우저에서 바로'),
        h('h1', {}, '템플릿을 고르고, 내용을 채우고,', h('br'), h('em', {}, 'PDF로 완성'), '하는 포트폴리오'),
        h('p', { class: 'lead' }, '개발 · 디자인 · 마케팅 · 기획 — 직군에 상관없이 같은 형식으로 쓰고, 디자인은 클릭 한 번으로 바꿉니다. 마음에 드는 템플릿을 직접 만들어 링크로 공유할 수도 있습니다.'),
        h('div', { class: 'hero-actions' },
          btn('새 포트폴리오 만들기', () => chooseTemplateThenContent(templates, samples, myDocs), 'primary lg'),
          btn('샘플 둘러보기', () => $('#samples').scrollIntoView({ behavior: 'smooth' }), 'lg'))),
      docSections,
      h('section', { class: 'block' },
        h('div', { class: 'block-head' }, h('h2', {}, '템플릿'), h('p', { class: 'muted' }, '같은 내용을 어떤 디자인으로든 — 문서를 연 뒤에도 바꿀 수 있습니다.'),
          btn('+ 새 템플릿', () => go('#/template/new'), 'sm ghost')),
        h('div', { class: 'grid tpls' }, templates.map(tplCard))),
      h('section', { class: 'block', id: 'samples' },
        h('div', { class: 'block-head' }, h('h2', {}, '직군별 샘플'), h('p', { class: 'muted' }, '가상의 인물로 만든 예시 — 내 정보로 바꾸기만 하면 됩니다.')),
        h('div', { class: 'grid samples' }, samples.map(sampleCard))),
      h('footer', { class: 'site-foot' },
        h('p', {}, user
          ? 'Portfolio Studio · 로그인한 동안 문서 · 내 템플릿 · 업로드한 이미지는 내 계정(서버)에 저장됩니다. 로그인 전에 만든 문서는 이 브라우저(IndexedDB)에 남습니다.'
          : 'Portfolio Studio · 로그인하지 않으면 모든 문서와 템플릿은 이 브라우저(IndexedDB)에만 저장되며 서버로 전송되지 않습니다.'),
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

/** 새 문서의 내용 고르기: 빈 문서 · 내 문서에서 불러오기 · 샘플 */
function chooseContent(t, samples, myDocs = []) {
  const std = t.schema === STD || !t.fields;
  let choice = 'blank';
  const docOpts = std ? myDocs.filter((d) => d.schema === STD).slice(0, 20).map((d) => ({
    id: `doc:${d.where}:${d.id}`, title: d.name || '이름 없는 문서', initial: (d.person || d.name || '?').slice(0, 1),
    sub: [d.person, `${timeAgo(d.updatedAt)} 수정`, d.where === 'local' && cloud.session.user ? '이 브라우저' : ''].filter(Boolean).join(' · '),
  })) : [];
  const sampleOpts = std ? samples.map((s) => ({ id: s.id, title: `${s.title} 샘플`, sub: `${s.person} · ${s.role}`, avatar: s.avatar })) : [];
  const option = (o, checked = false) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'content', value: o.id, checked, onchange: () => { choice = o.id; } }),
    o.avatar ? h('img', { src: o.avatar, alt: '' }) : h('span', { class: `choice-icon ${o.initial ? 'doc' : ''}` }, o.initial ?? '＋'),
    h('span', {}, h('b', {}, o.title), h('small', {}, o.sub)));
  modal({
    title: `${t.name}로 시작`,
    body: h('div', { class: 'stack' },
      h('p', { class: 'muted' }, '어떤 내용으로 시작할까요? 예전에 쓴 문서나 샘플로 시작하면 내 정보로 고치기 쉽습니다.'),
      h('div', { class: 'choices' }, option({ id: 'blank', title: '빈 문서', sub: '내 정보로 처음부터 채웁니다' }, true)),
      docOpts.length ? [h('h4', { class: 'choice-head' }, '내 문서에서 불러오기'),
        h('p', { class: 'hint' }, '예전에 작성한 경력 · 프로젝트 · 연락처를 그대로 가져와 이 디자인으로 새 문서를 만듭니다. 원래 문서는 바뀌지 않습니다.'),
        h('div', { class: 'choices' }, docOpts.map((o) => option(o)))] : null,
      sampleOpts.length ? [h('h4', { class: 'choice-head' }, '샘플로 시작'), h('div', { class: 'choices' }, sampleOpts.map((o) => option(o)))] : null),
    actions: [{ label: '취소' }, {
      label: '시작하기', primary: true, onClick: () => {
        if (choice.startsWith('doc:')) go(`#/new?template=${encodeURIComponent(t.id)}&from=${encodeURIComponent(choice.slice(4))}`);
        else go(`#/new?template=${encodeURIComponent(t.id)}&sample=${encodeURIComponent(choice)}`);
      },
    }],
  });
}

function chooseTemplateThenContent(templates, samples, myDocs) {
  const m = modal({
    title: '템플릿 선택',
    wide: true,
    body: h('div', { class: 'tpl-pick' }, templates.map((t) => h('button', { type: 'button', class: 'tpl-pick-item', onclick: () => { m.close(); chooseContent(t, samples, myDocs); } },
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

/** from = "cloud:<id>" | "local:<id>" — 내 문서의 내용을 불러와 새 문서로 */
async function createDoc(tid, sid, from) {
  loading('새 문서를 만드는 중…');
  const tpl = await reg.getTemplate(tid || 'editorial-dark');
  const fields = await reg.fieldsOf(tpl);
  const std = tpl.schema === STD || !tpl.fields;
  let data;
  let name = '새 포트폴리오';
  const [fromWhere, fromId] = from?.split(':') ?? [];
  const src = std && fromId ? (await repo.docs.get(fromId, fromWhere))?.doc : null;
  if (from && !src) toast('불러올 문서를 찾지 못해 빈 문서로 시작합니다.', 'error');
  if (src && src.schema === STD) {
    data = structuredClone(src.data);
    name = `${src.name} · ${tpl.name}`;
  } else if (sid && sid !== 'blank' && std) {
    const s = await reg.loadSample(sid);
    data = s.data;
    name = s.name;
  } else {
    data = std ? blankData(fields) : defaultData(fields, { sample: true });
  }
  const now = Date.now();
  const doc = { id: uid('d-'), name, template: tpl.id, schema: std ? STD : `custom:${tpl.id}`, data, createdAt: now, updatedAt: now };
  await repo.docs.create(doc);
  location.replace(`#/doc/${doc.id}`);
}

/** d: 전체 문서 또는 홈 목록의 메타({id, where}) */
async function fullDoc(d) {
  if (d.data) return d;
  const found = await repo.docs.get(d.id, d.where);
  if (!found) throw new Error('문서를 찾을 수 없습니다.');
  return found.doc;
}

async function duplicateDoc(d) {
  const src = await fullDoc(d);
  const now = Date.now();
  const copy = { id: uid('d-'), name: `${src.name} 사본`, template: src.template, schema: src.schema, data: structuredClone(src.data), createdAt: now, updatedAt: now };
  await repo.docs.create(copy);
  toast('문서를 복제했습니다.');
  return copy;
}

async function exportDocFile(d) {
  const doc = await fullDoc(d);
  download(`${slug(doc.name)}.portfolio.json`, JSON.stringify(documentPackage(doc), null, 2), 'application/json');
}

const fmtTime = (ts) => {
  const abs = new Date(ts).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
  return Date.now() - ts < 86_400_000 ? `${abs} · ${timeAgo(ts)}` : abs;
};

async function viewEditor(id) {
  const slow = setTimeout(() => loading('문서를 불러오는 중…'), 150);
  let found;
  try { found = await repo.docs.get(id); } catch (e) {
    clearTimeout(slow);
    app.replaceChildren(topbar([logo()], []), h('main', { class: 'center-msg' }, h('h1', {}, '문서를 열 수 없습니다'), h('p', { class: 'muted' }, e.message),
      h('div', { class: 'hero-actions' }, btn('다시 시도', route, 'primary'), btn('홈으로', () => go('#/')))));
    return;
  }
  clearTimeout(slow);
  if (!found) {
    toast(cloud.session.user ? '문서를 찾을 수 없습니다.' : '문서를 찾을 수 없습니다. 계정에 저장한 문서라면 로그인해 주세요.', 'error', 5000);
    location.replace('#/');
    return;
  }
  const { doc } = found;
  let where = found.where;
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

  const status = h('span', { class: 'save-state' });
  const infoBar = h('div', { class: 'info-bar', hidden: true });
  const warn = h('div', { class: 'warn-bar', hidden: true });
  const formEl = h('div', { class: 'form' });
  const host = h('div', { class: 'preview-host' });
  const tplSelect = h('select', { class: 'tpl-select', 'aria-label': '템플릿', onchange: (e) => switchTemplate(e.target.value) },
    compatible.map((t) => h('option', { value: t.id }, `${t.name}${t.builtin ? '' : ' · 내 템플릿'}`)));
  tplSelect.value = tpl.id;
  const nameInput = h('input', { class: 'doc-name', value: doc.name, 'aria-label': '문서 이름', oninput: (e) => { doc.name = e.target.value; dirty(); } });

  const menu = dropdown('더보기', [
    ['버전 기록 · 예전 내용 불러오기', openHistory],
    ['HTML 파일로 저장', async () => { await refresh.flush(); download(`${slug(doc.name)}.html`, await standaloneHTML(currentHTML), 'text/html'); }],
    ['새 탭에서 열기', async () => { await refresh.flush(); window.open(URL.createObjectURL(new Blob([withBase(currentHTML)], { type: 'text/html' })), '_blank', 'noopener'); }],
    ['문서 파일로 내보내기 (.json)', () => exportDocFile(doc)],
    ['문서 복제', async () => { await save.flush(); const c = await duplicateDoc(doc); go(`#/doc/${c.id}`); }],
    ['이 템플릿 복제해서 수정', () => go(`#/template/new?from=${tpl.id}`)],
  ]);

  const main = h('main', { class: 'editor show-form' },
    h('aside', { class: 'pane-form' }, formEl),
    h('section', { class: 'pane-preview' }, infoBar, warn, host));
  const tabs = h('div', { class: 'mobile-tabs' },
    btn('편집', () => { main.className = 'editor show-form'; }), btn('미리보기', () => { main.className = 'editor show-preview'; preview.fit(); }));

  app.replaceChildren(
    topbar([h('a', { class: 'back', href: '#/', 'aria-label': '홈으로' }, '←'), nameInput],
      [status, tplSelect, btn('PDF로 저장', printDoc, 'primary'), menu]),
    tabs, main);

  const preview = new Preview(host);
  let currentHTML = '';

  // ── 저장: 이 브라우저(즉시) 또는 내 계정(rev로 충돌 검사) ──
  let edits = 0;       // 바뀐 횟수
  let saved = 0;       // 저장이 끝난 시점의 edits
  let inflight = null;
  let again = false;
  let blocked = false; // 충돌 해결 · 옮기는 중에는 저장 멈춤
  let forceNext = false;
  let recovered = false;
  let lastErrorToast = 0;
  let retryTimer = null;

  function paintStatus(state) {
    const pending = edits !== saved;
    status.textContent = state === 'error' ? '저장 실패' : state === 'conflict' ? '저장 안 됨 (충돌)'
      : pending ? '저장 중…' : where === 'cloud' ? '계정에 저장됨' : '저장됨';
    status.classList.toggle('dirty', pending || Boolean(state));
    status.classList.toggle('error', state === 'error' || state === 'conflict');
    status.title = where === 'cloud' ? '내 계정(서버)에 저장됩니다 · 버전 기록이 남습니다' : '이 브라우저에만 저장됩니다';
  }

  function paintInfo() {
    infoBar.hidden = true;
    if (where !== 'local') return;
    if (repo.signedIn()) {
      infoBar.hidden = false;
      infoBar.replaceChildren(h('span', {}, '이 문서는 이 브라우저에만 저장되어 있습니다.'),
        h('button', { class: 'link', onclick: () => moveHere().catch(fail) }, '계정으로 옮기기'));
    } else if (recovered) {
      infoBar.hidden = false;
      infoBar.replaceChildren(h('span', {}, '로그인이 만료되어 이 브라우저에 저장하고 있습니다.'),
        h('button', { class: 'link', onclick: () => loginPrompt('다시 로그인', '다시 로그인하면 이 문서로 돌아오고, 계정으로 옮길 수 있습니다.') }, '다시 로그인'));
    }
  }

  function persist() {
    if (inflight) { again = true; return inflight; }
    inflight = (async () => {
      do {
        again = false;
        if (blocked || edits === saved) return;
        const at = edits;
        const opts = forceNext ? { force: true } : {};
        forceNext = false;
        doc.updatedAt = Date.now();
        try {
          await repo.docs.save(doc, where, opts);
          saved = at;
          paintStatus();
        } catch (e) { onSaveError(e); return; }
      } while (again);
    })().finally(() => { inflight = null; });
    return inflight;
  }
  const save = debounce(persist, 1000);

  function onSaveError(e) {
    if (e.status === 409 && e.code === 'conflict') { blocked = true; paintStatus('conflict'); resolveConflict(); return; }
    if (e.status === 401) { recoverExpired().catch(fail); return; }
    paintStatus('error');
    if (Date.now() - lastErrorToast > 15000) { lastErrorToast = Date.now(); fail(e); }
    clearTimeout(retryTimer);
    if (e.status !== 400 && e.status !== 413) retryTimer = setTimeout(() => save(), 8000); // 네트워크 문제는 잠시 후 다시
  }

  function resolveConflict() {
    let chosen = false;
    const pick = (fn) => async () => { chosen = true; try { await fn(); } catch (e) { fail(e); } };
    modal({
      title: '다른 곳에서 먼저 수정된 문서입니다',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '이 문서가 다른 기기나 브라우저 탭에서 저장되어 지금 화면의 내용과 달라졌습니다. 어떻게 할까요?'),
        h('ul', { class: 'hint-list' },
          h('li', {}, h('b', {}, '최신 내용 불러오기'), ' — 다른 곳에서 저장한 내용을 엽니다. 이 화면에서 바꾼 내용은 버려집니다.'),
          h('li', {}, h('b', {}, '사본으로 저장'), ' — 이 화면의 내용을 새 문서로 따로 저장합니다.'),
          h('li', {}, h('b', {}, '덮어쓰기'), ' — 이 화면의 내용으로 저장합니다. 덮어쓴 내용은 버전 기록에 남습니다.'))),
      actions: [
        { label: '최신 내용 불러오기', onClick: pick(() => { saved = edits; blocked = false; route(); }) },
        { label: '사본으로 저장', onClick: pick(async () => { const c = await duplicateDoc(doc); saved = edits; blocked = false; go(`#/doc/${c.id}`); }) },
        { label: '덮어쓰기', primary: true, onClick: pick(async () => { blocked = false; forceNext = true; await persist(); }) },
      ],
      onClose: () => { if (!chosen) { blocked = false; paintStatus('conflict'); } },
    });
  }

  /** 로그인이 만료되면 지금 내용을 이 브라우저에 복구본으로 저장하고 계속 편집 */
  async function recoverExpired() {
    blocked = true;
    const copy = { ...structuredClone(doc), id: uid('d-'), name: `${doc.name} (복구본)` };
    delete copy.rev;
    await store.docs.put(copy);
    doc.id = copy.id;
    doc.name = copy.name;
    delete doc.rev;
    nameInput.value = doc.name;
    where = 'local';
    recovered = true;
    saved = edits;
    blocked = false;
    history.replaceState(null, '', `#/doc/${doc.id}`);
    paintStatus();
    paintInfo();
    toast('로그인이 만료되어 지금 내용을 이 브라우저에 “복구본”으로 저장했습니다. 다시 로그인한 뒤 계정으로 옮길 수 있습니다.', 'error', 9000);
  }

  async function moveHere() {
    await save.flush();
    blocked = true;
    const at = edits;
    try {
      const moved = await repo.docs.moveToCloud(doc);
      if (moved.id !== doc.id) { doc.id = moved.id; history.replaceState(null, '', `#/doc/${doc.id}`); }
      doc.rev = moved.rev;
      where = 'cloud';
      saved = at;
    } finally { blocked = false; }
    paintStatus();
    paintInfo();
    if (edits !== saved) save();
    toast('문서를 계정으로 옮겼습니다. 이제 다른 기기에서도 열 수 있고 버전 기록이 남습니다.');
  }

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
  const dirty = () => { edits++; paintStatus(); save(); };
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

  // ── 버전 기록 ──
  async function openHistory() {
    if (where !== 'cloud') {
      if (repo.signedIn()) {
        modal({
          title: '버전 기록',
          body: h('p', { class: 'muted' }, '이 문서는 이 브라우저에만 저장되어 있어 버전 기록이 없습니다. 계정으로 옮기면 이후 변경 내용이 자동으로 기록되고, 언제든 예전 내용을 불러올 수 있습니다.'),
          actions: [{ label: '닫기' }, { label: '계정으로 옮기기', primary: true, onClick: () => moveHere().catch(fail) }],
        });
      } else {
        loginPrompt('버전 기록은 로그인하면 쓸 수 있습니다', '로그인하면 문서가 내 계정에 저장되고, 고칠 때마다 버전 기록이 자동으로 남아 예전 내용을 불러오거나 복원할 수 있습니다. 지금 이 브라우저에 있는 문서는 로그인한 뒤 계정으로 옮길 수 있습니다.');
      }
      return;
    }
    await save.flush();
    showHistory();
  }

  function showHistory() {
    const list = h('div', { class: 'ver-list' }, h('p', { class: 'hint' }, '불러오는 중…'));
    const pvHost = h('div', { class: 'preview-host' });
    const pvTitle = h('div', { class: 'ver-title' });
    const labelInput = h('input', { placeholder: '버전 이름 (선택) · 예: 제출용 최종', maxlength: 60, 'aria-label': '버전 이름', onkeydown: (e) => { if (e.key === 'Enter') saveNow(); } });
    let selected = null;
    let seq = 0;
    let pv = null;

    const saveBtn = btn('지금 상태 저장', saveNow, 'sm');
    const restoreBtn = btn('이 버전으로 복원', restore, 'primary sm');
    restoreBtn.hidden = true;
    const m = modal({
      title: '버전 기록',
      wide: true,
      body: h('div', { class: 'ver' },
        h('div', { class: 'ver-side' },
          h('div', { class: 'ver-save' }, labelInput, saveBtn),
          h('p', { class: 'hint' }, '마지막 기록 후 10분이 지나 고치면 직전 상태가 자동으로 기록됩니다 (문서마다 최근 30개).'),
          list),
        h('div', { class: 'ver-main' }, h('div', { class: 'ver-bar' }, pvTitle, restoreBtn), h('div', { class: 'ver-preview' }, pvHost))),
      onClose: () => pv?.destroy(),
    });
    pv = new Preview(pvHost);
    const tplLabel = (tid) => all.find((t) => t.id === tid)?.name ?? '삭제된 템플릿';
    const label = (v) => v.label || (v.auto ? '자동 기록' : '직접 저장한 버전');

    async function select(v, item) {
      list.querySelectorAll('.ver-item').forEach((el) => el.classList.toggle('on', el === item));
      selected = v;
      restoreBtn.hidden = !v;
      pvTitle.replaceChildren(h('b', {}, v ? label(v) : '현재 문서'), h('small', {}, v ? fmtTime(v.at) : '지금 편집 중인 내용'));
      const my = ++seq;
      try {
        let html = currentHTML;
        if (v) {
          const ver = await cloud.getVersion(doc.id, v.vid);
          const vt = await reg.getTemplate(ver.template).catch(() => tpl);
          html = renderDocument(vt.html, ver.data, await reg.fieldsOf(vt));
        }
        if (my === seq) await pv.show(html);
      } catch (e) { if (my === seq) fail(e); }
    }

    function item(v, title, sub, tag) {
      const el = h('button', { type: 'button', class: 'ver-item', onclick: () => select(v, el) },
        h('span', { class: 'ver-item-head' }, h('b', {}, title), tag ? h('span', { class: `ver-tag ${tag === '저장' ? 'manual' : ''}` }, tag) : null),
        h('small', {}, sub));
      return el;
    }

    async function load() {
      const versions = await cloud.listVersions(doc.id);
      const current = item(null, '현재 문서', `${timeAgo(doc.updatedAt)} 저장`);
      list.replaceChildren(current, ...(versions.length
        ? versions.map((v) => item(v, label(v), [fmtTime(v.at), v.name !== doc.name ? v.name : '', v.template !== doc.template ? tplLabel(v.template) : ''].filter(Boolean).join(' · '), v.auto ? '자동' : '저장'))
        : [h('p', { class: 'hint ver-empty' }, '아직 버전 기록이 없습니다. 위에서 지금 상태를 저장해 두면 나중에 이 내용으로 되돌릴 수 있습니다.')]));
      await select(null, current);
    }

    async function saveNow() {
      saveBtn.disabled = true;
      try {
        await save.flush();
        if (edits !== saved) throw new Error('아직 저장되지 않은 변경 사항이 있습니다. 잠시 후 다시 시도해 주세요.');
        await cloud.saveVersion(doc.id, labelInput.value.trim());
        labelInput.value = '';
        toast('지금 상태를 버전으로 저장했습니다.');
        await load();
      } catch (e) { fail(e); } finally { saveBtn.disabled = false; }
    }

    async function restore() {
      if (!selected) return;
      const ok = await confirmDialog(`${fmtTime(selected.at)} 버전으로 복원할까요? 지금 내용은 버전 기록에 “복원 전 자동 저장”으로 남아 언제든 되돌릴 수 있습니다.`, { okLabel: '복원' });
      if (!ok) return;
      try {
        await save.flush();
        await cloud.restoreVersion(doc.id, selected.vid);
        saved = edits;
        m.close();
        toast('선택한 버전으로 복원했습니다.');
        route();
      } catch (e) { fail(e); }
    }

    load().catch((e) => { list.replaceChildren(h('p', { class: 'hint error' }, `버전 기록을 불러오지 못했습니다: ${e.message}`)); });
  }

  paintStatus();
  paintInfo();
  renderForm(formEl, groups, doc.data, onChange, { accent: tpl.accent });
  await refresh.flush();
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save.flush(); } if ((e.ctrlKey || e.metaKey) && e.key === 'p') { e.preventDefault(); printDoc(); } };
  const beforeUnload = (e) => { if (edits !== saved) { save.flush(); e.preventDefault(); e.returnValue = ''; } };
  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', beforeUnload);
  teardown = async () => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', beforeUnload);
    clearTimeout(retryTimer);
    await save.flush();
    preview.destroy();
  };
}

/** items: [텍스트, 동작, class] — 동작이 없으면 안내 문구 */
function dropdown(label, items) {
  const root = h('div', { class: 'dropdown' });
  const panel = h('div', { class: 'dropdown-panel', role: 'menu', hidden: true }, items.map(([text, fn, cls]) => (fn
    ? h('button', { type: 'button', role: 'menuitem', class: cls ?? '', onclick: async () => { panel.hidden = true; try { await fn(); } catch (e) { fail(e); } } }, text)
    : h('div', { class: 'menu-note' }, text))));
  const toggle = btn([label, ' ▾'], (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; });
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
    tpl = await repo.templates.get(id);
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
    try {
      tpl.where = await repo.templates.put(structuredClone(tpl));
    } catch (e) { fail(e); return; }
    unsaved = false;
    status.textContent = '저장됨';
    status.classList.remove('dirty');
    if (isNew) { history.replaceState(null, '', `#/template/${tpl.id}`); isNew = false; }
    toast(tpl.where === 'cloud' ? '내 계정의 템플릿에 저장했습니다.' : '내 템플릿(이 브라우저)에 저장했습니다.');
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
      await repo.templates.put(tpl);
      toast(`“${tpl.name}” 템플릿을 추가했습니다.`);
      route();
    } else if (pkg.format?.startsWith('portfolio-studio/document')) {
      const doc = documentFromPackage(pkg);
      if (!(await reg.getTemplate(doc.template).catch(() => null))) doc.template = 'editorial-dark';
      await repo.docs.create(doc);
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
    try { await repo.templates.put(tpl); } catch (e) { fail(e); return; }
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
