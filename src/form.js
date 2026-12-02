// 필드 정의 → 편집 폼. 값은 data 객체를 직접 고치고 onChange()로 알립니다.
import { h, toast } from './ui.js';
import { defaultData } from './engine.js';

const HINTS = {
  richtext: '줄바꿈 유지 · **굵게** 로 강조',
  lines: '한 줄에 하나씩',
  tags: '쉼표로 구분',
};

/** groups: [{title, fields}] */
export function renderForm(root, groups, data, onChange, opts = {}) {
  root.replaceChildren(...groups.map((g, gi) =>
    h('details', { class: 'group', open: gi < (opts.openGroups ?? 2) },
      h('summary', {}, h('span', {}, g.title), h('small', {}, `${g.fields.length}`)),
      h('div', { class: 'group-body' }, g.fields.map((f) => field(f, data, onChange, opts))))));
}

function field(f, obj, onChange, opts) {
  if (f.type === 'list') return listField(f, obj, onChange, opts);
  const id = `f-${Math.random().toString(36).slice(2, 9)}`;
  const set = (v) => { obj[f.key] = v; onChange(f.key); };
  const val = obj[f.key] ?? '';
  let control;
  switch (f.type) {
    case 'richtext':
    case 'lines':
    case 'html':
      control = h('textarea', {
        id, rows: f.type === 'html' ? 6 : 3, value: val, placeholder: f.placeholder ?? '', spellcheck: f.type !== 'html',
        class: f.type === 'html' ? 'code' : '', oninput: (e) => { autosize(e.target); set(e.target.value); },
      });
      requestAnimationFrame(() => autosize(control));
      break;
    case 'image':
      control = imageField(f, obj, set);
      break;
    case 'color':
      control = colorField(f, obj, set, opts);
      break;
    default:
      control = h('input', {
        id, type: f.type === 'url' ? 'url' : 'text', value: val, placeholder: f.placeholder ?? (f.type === 'url' ? 'https://' : ''),
        oninput: (e) => set(e.target.value),
      });
  }
  const hint = f.hint ?? HINTS[f.type];
  return h('div', { class: `field t-${f.type}` },
    h('label', { for: id }, f.label ?? f.key, opts.showKeys ? h('code', {}, f.key) : null),
    control,
    hint ? h('p', { class: 'hint' }, hint) : null);
}

function autosize(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.min(ta.scrollHeight + 2, 420)}px`;
}

function colorField(f, obj, set, opts) {
  const fallback = opts.accent ?? '#4f46e5';
  const color = h('input', { type: 'color', value: obj[f.key] || fallback, oninput: (e) => { text.value = e.target.value; set(e.target.value); state(); } });
  const text = h('input', { type: 'text', class: 'mono', value: obj[f.key] ?? '', placeholder: `기본값 ${fallback}`, oninput: (e) => {
    const v = e.target.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) color.value = v;
    set(v); state();
  } });
  const reset = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { text.value = ''; color.value = fallback; set(''); state(); } }, '기본값');
  const state = () => { reset.disabled = !obj[f.key]; };
  state();
  return h('div', { class: 'color-row' }, color, text, reset);
}

// ── 이미지: 업로드 시 큰 사진을 줄여 data URL로 저장 ──
function imageField(f, obj, set) {
  const preview = h('div', { class: 'img-preview' });
  const removeBtn = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { set(''); paint(); } }, '제거');
  const paint = () => {
    const v = obj[f.key];
    preview.replaceChildren(v ? h('img', { src: v, alt: '' }) : h('span', {}, '이미지를 끌어다 놓거나 선택하세요'));
    preview.classList.toggle('empty', !v);
    removeBtn.disabled = !v;
  };
  const accept = async (file) => {
    if (!file?.type.startsWith('image/')) { toast('이미지 파일만 넣을 수 있습니다.', 'error'); return; }
    try {
      preview.classList.add('busy');
      set(await imageToDataURL(file));
      paint();
    } catch (e) { toast(`이미지를 읽지 못했습니다: ${e.message}`, 'error'); }
    finally { preview.classList.remove('busy'); }
  };
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => accept(e.target.files[0]) });
  preview.addEventListener('click', () => input.click());
  preview.addEventListener('dragover', (e) => { e.preventDefault(); preview.classList.add('drag'); });
  preview.addEventListener('dragleave', () => preview.classList.remove('drag'));
  preview.addEventListener('drop', (e) => { e.preventDefault(); preview.classList.remove('drag'); accept(e.dataTransfer.files[0]); });
  paint();
  return h('div', { class: 'img-field' }, preview,
    h('div', { class: 'img-actions' }, h('button', { type: 'button', class: 'btn sm', onclick: () => input.click() }, '이미지 선택'), removeBtn, input));
}

export async function imageToDataURL(file, max = 1800) {
  const read = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
  if (file.type === 'image/svg+xml' || file.type === 'image/gif') return read(file);
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), hgt = Math.round(bmp.height * scale);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: hgt });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bmp, 0, 0, w, hgt);
  let alpha = false;
  if (file.type === 'image/png' || file.type === 'image/webp') {
    const px = ctx.getImageData(0, 0, w, hgt).data;
    for (let i = 3; i < px.length; i += 16) if (px[i] < 250) { alpha = true; break; }
  }
  return canvas.toDataURL(alpha ? 'image/png' : 'image/jpeg', 0.86);
}

// ── 반복 목록 ──
function listField(f, obj, onChange, opts) {
  if (!Array.isArray(obj[f.key])) obj[f.key] = [];
  const items = obj[f.key];
  const wrap = h('div', { class: 'field t-list' });
  const openSet = new Set();
  const titleOf = (item, i) => {
    const key = f.itemLabel ?? f.fields?.find((x) => x.type === 'text')?.key;
    return (key && String(item[key] ?? '').trim()) || `${f.label} ${i + 1}`;
  };
  const paint = () => {
    const list = h('div', { class: 'items' }, items.map((item, i) => {
      const det = h('details', { class: 'item', open: openSet.has(item) || items.length === 1 },
        h('summary', {},
          h('span', { class: 'item-no' }, String(i + 1).padStart(2, '0')),
          h('span', { class: 'item-title' }, titleOf(item, i)),
          h('span', { class: 'item-tools' },
            tool('↑', '위로', i === 0, () => move(i, -1)),
            tool('↓', '아래로', i === items.length - 1, () => move(i, 1)),
            tool('⧉', '복제', items.length >= (f.max ?? 99), () => { items.splice(i + 1, 0, structuredClone(item)); openSet.add(items[i + 1]); changed(); }),
            tool('✕', '삭제', false, () => { items.splice(i, 1); changed(); }))),
        h('div', { class: 'item-body' }, (f.fields ?? []).map((sf) => field(sf, item, (k) => {
          if (k === (f.itemLabel ?? '')) det.querySelector('.item-title').textContent = titleOf(item, i);
          onChange(`${f.key}.${i}.${k}`);
        }, opts))));
      det.addEventListener('toggle', () => (det.open ? openSet.add(item) : openSet.delete(item)));
      return det;
    }));
    const full = items.length >= (f.max ?? 99);
    wrap.replaceChildren(
      h('div', { class: 'list-head' }, h('label', {}, f.label, h('small', {}, ` ${items.length}${f.max ? ` / ${f.max}` : ''}`)), opts.showKeys ? h('code', {}, f.key) : null),
      f.hint ? h('p', { class: 'hint' }, f.hint) : null,
      list,
      h('button', { type: 'button', class: 'btn sm add', disabled: full, onclick: () => {
        const item = defaultData(f.fields ?? []);
        items.push(item); openSet.add(item); changed();
      } }, full ? `최대 ${f.max}개` : `+ ${f.label} 추가`));
  };
  const tool = (label, title, disabled, fn) => h('button', { type: 'button', class: 'icon-btn', title, 'aria-label': title, disabled, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); } }, label);
  const move = (i, d) => { const [x] = items.splice(i, 1); items.splice(i + d, 0, x); changed(); };
  const changed = () => { paint(); onChange(f.key); };
  paint();
  return wrap;
}
