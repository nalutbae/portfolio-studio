#!/usr/bin/env node
// 샘플(가상 인물)용 일러스트 · 프로젝트 이미지 생성기 → samples/assets/*.svg
// 실제 인물 사진이나 실제 서비스 화면을 쓰지 않기 위해 모든 이미지를 코드로 그립니다.
//   node scripts/gen-sample-art.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const OUT = new URL('../samples/assets/', import.meta.url);
const FONT = `Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif`;
const MONO = `'JetBrains Mono', Consolas, Menlo, monospace`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ── 기본 도형 ──
const R = (x, y, w, h, r, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const C = (cx, cy, r, fill, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
const T = (x, y, s, size, fill, { w = 600, anchor = 'start', font = FONT, extra = '' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`;
const L = (x1, y1, x2, y2, stroke, w = 2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const svg = (w, h, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>\n`;
const grad = (id, a, b, x2 = 1, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const bars = (x, y, n, w, gap, hs, fill, r = 6) => hs.slice(0, n).map((h, i) => R(x + i * (w + gap), y - h, w, h, r, fill)).join('');
const smooth = (pts) => pts.map((p, i) => {
  if (i === 0) return `M${p[0]} ${p[1]}`;
  const [px, py] = pts[i - 1];
  const mx = (px + p[0]) / 2;
  return `C${mx} ${py} ${mx} ${p[1]} ${p[0]} ${p[1]}`;
}).join(' ');

/** 배경 + 앱 창 프레임 */
function frame(p, inner, { dark = false, title = '' } = {}) {
  const win = dark ? '#151821' : '#ffffff';
  const bar = dark ? '#1f2330' : '#eef0f4';
  return R(0, 0, 1600, 1000, 0, 'url(#bg)') +
    `<g filter="url(#sh)">${R(110, 80, 1380, 840, 22, win)}</g>` +
    `<clipPath id="win"><rect x="110" y="80" width="1380" height="840" rx="22"/></clipPath>` +
    `<g clip-path="url(#win)">${R(110, 80, 1380, 54, 0, bar)}` +
    C(146, 107, 8, '#ff6b5e') + C(172, 107, 8, '#ffbd2e') + C(198, 107, 8, '#28c840') +
    (title ? R(620, 94, 360, 26, 13, dark ? '#2a2f3d' : '#ffffff') + T(800, 112, title, 15, dark ? '#9aa3b5' : '#7b8190', { w: 500, anchor: 'middle', font: MONO }) : '') +
    inner + '</g>';
}
const SHADOW = `<filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="24" stdDeviation="28" flood-color="#0b1020" flood-opacity=".22"/></filter>`;

// ───────────────── 프로젝트 이미지 ─────────────────
function architecture(p) {
  const node = (x, y, w, h, label, sub, fill = '#1d2230', stroke = '#343b4f', tc = '#e8ecf5') =>
    R(x, y, w, h, 16, fill, `stroke="${stroke}" stroke-width="2"`) + T(x + 24, y + 44, label, 24, tc, { w: 700 }) + T(x + 24, y + 76, sub, 16, '#8b93a7', { w: 500, font: MONO });
  const arrow = (x1, y1, x2, y2, c = '#5b6478') => L(x1, y1, x2, y2, c, 3, 'marker-end="url(#ar)"');
  const dots = Array.from({ length: 26 * 15 }, (_, i) => C(150 + (i % 26) * 52, 170 + Math.floor(i / 26) * 50, 1.6, '#2a3040')).join('');
  const inner = dots +
    T(160, 190, p.title, 30, '#f4f6fb', { w: 800 }) + T(160, 224, p.sub, 18, '#8b93a7', { w: 500, font: MONO }) +
    p.producers.map((s, i) => node(160, 280 + i * 150, 270, 110, s[0], s[1])).join('') +
    p.producers.map((_, i) => arrow(432, 335 + i * 150, 560, 485)).join('') +
    R(565, 300, 150, 370, 18, p.accent) + T(640, 470, p.bus[0], 26, '#fff', { w: 800, anchor: 'middle' }) + T(640, 504, p.bus[1], 16, 'rgba(255,255,255,.8)', { w: 500, anchor: 'middle', font: MONO }) +
    arrow(718, 485, 830, 485, p.accent) +
    node(835, 410, 270, 150, p.core[0], p.core[1], '#232a3c', p.accent) + T(859, 530, p.core[2], 15, p.accent, { w: 600, font: MONO }) +
    p.consumers.map((s, i) => arrow(1107, 485, 1190, 330 + i * 150)).join('') +
    p.consumers.map((s, i) => node(1195, 275 + i * 150, 255, 110, s[0], s[1])).join('') +
    R(160, 760, 1290, 110, 16, '#1a1e2a', 'stroke="#2c3244" stroke-width="2"') +
    p.footer.map((s, i) => T(200 + i * 322, 805, s[0], 15, '#7f889c', { w: 600, font: MONO }) + T(200 + i * 322, 840, s[1], 22, '#e8ecf5', { w: 700 })).join('');
  const defs = grad('bg', p.bg1, p.bg2) + SHADOW + `<marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#5b6478"/></marker>`;
  return svg(1600, 1000, frame(p, inner, { dark: true, title: p.url }), defs);
}

function dashboard(p) {
  const k = p.kpis.map((d, i) => R(420 + i * 262, 230, 244, 130, 16, '#f6f7fb') + T(444 + i * 262, 272, d[0], 17, '#7b8190', { w: 600 }) +
    T(444 + i * 262, 330, d[1], 40, i === 0 ? p.accent : '#151821', { w: 800 })).join('');
  const nav = p.nav.map((s, i) => R(140, 220 + i * 56, 210, 42, 10, i === 0 ? p.accent : 'transparent') +
    R(160, 236 + i * 56, 12, 12, 3, i === 0 ? '#fff' : '#c4c9d4') + T(186, 247 + i * 56, s, 17, i === 0 ? '#fff' : '#5f6676', { w: 600 })).join('');
  const pts = p.series.map((v, i) => [440 + i * 62, 690 - v * 2.6]);
  const area = `${smooth(pts)} L${pts[pts.length - 1][0]} 700 L440 700 Z`;
  const rows = p.rows.map((r, i) => R(1150, 430 + i * 62, 300, 50, 10, i % 2 ? '#ffffff' : '#f6f7fb') + C(1176, 455 + i * 62, 9, r[2]) +
    T(1196, 461 + i * 62, r[0], 16, '#2b303b', { w: 600 }) + T(1430, 461 + i * 62, r[1], 16, '#7b8190', { w: 600, anchor: 'end', font: MONO })).join('');
  const inner = R(110, 134, 270, 786, 0, '#fafbfd') + C(166, 182, 18, p.accent) + T(196, 189, p.brand, 22, '#151821', { w: 800 }) + nav +
    T(420, 196, p.title, 30, '#151821', { w: 800 }) + R(1290, 168, 160, 40, 20, p.accent) + T(1370, 194, p.cta, 16, '#fff', { w: 700, anchor: 'middle' }) + k +
    R(420, 390, 700, 360, 16, '#ffffff', 'stroke="#eceef3" stroke-width="2"') + T(444, 430, p.chart, 18, '#2b303b', { w: 700 }) +
    [0, 1, 2, 3].map((i) => L(440, 500 + i * 66, 1100, 500 + i * 66, '#eef0f4', 2)).join('') +
    `<path d="${area}" fill="url(#ga)"/><path d="${smooth(pts)}" fill="none" stroke="${p.accent}" stroke-width="5"/>` +
    C(pts[pts.length - 1][0], pts[pts.length - 1][1], 9, '#fff', `stroke="${p.accent}" stroke-width="5"`) +
    T(1150, 412, p.listTitle, 18, '#2b303b', { w: 700 }) + rows +
    R(420, 780, 1030, 110, 16, '#f6f7fb') + bars(450, 870, 16, 46, 18, p.bars, p.accent2, 6);
  const defs = grad('bg', p.bg1, p.bg2) + SHADOW + `<linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.accent}" stop-opacity=".28"/><stop offset="1" stop-color="${p.accent}" stop-opacity="0"/></linearGradient>`;
  return svg(1600, 1000, frame(p, inner, { title: p.url }), defs);
}

function terminal(p) {
  const lines = p.lines.map((l, i) => {
    const y = 210 + i * 40;
    if (l[0] === '$') return T(160, y, '❯', 22, p.accent, { w: 700, font: MONO }) + T(192, y, l.slice(2), 22, '#e8ecf5', { w: 500, font: MONO });
    if (l[0] === '#') return T(160, y, l.slice(2), 20, '#6b7489', { w: 500, font: MONO });
    if (l[0] === '!') return T(160, y, l.slice(2), 20, p.accent2, { w: 600, font: MONO });
    return T(160, y, l, 20, '#b7bfd0', { w: 500, font: MONO, extra: 'xml:space="preserve"' });
  }).join('');
  const inner = lines + R(1080, 190, 360, 300, 18, '#1d2230', 'stroke="#343b4f" stroke-width="2"') +
    T(1110, 240, p.badge[0], 18, '#8b93a7', { w: 600, font: MONO }) + T(1110, 320, p.badge[1], 72, '#fff', { w: 800 }) +
    T(1110, 360, p.badge[2], 18, '#8b93a7', { w: 600 }) + bars(1110, 460, 9, 26, 10, [30, 44, 38, 60, 52, 76, 70, 88, 96], p.accent, 4);
  return svg(1600, 1000, frame(p, inner, { dark: true, title: p.title }), grad('bg', p.bg1, p.bg2) + SHADOW);
}

function phone(x, y, w, h, screen, p) {
  return `<g filter="url(#sh)">${R(x, y, w, h, 46, '#111318')}</g>` + R(x + 12, y + 12, w - 24, h - 24, 36, p.screenBg ?? '#ffffff') +
    `<clipPath id="ph${x}"><rect x="${x + 12}" y="${y + 12}" width="${w - 24}" height="${h - 24}" rx="36"/></clipPath>` +
    `<g clip-path="url(#ph${x})">${screen(x + 12, y + 12, w - 24, h - 24)}</g>` + R(x + w / 2 - 50, y + 22, 100, 26, 13, '#111318');
}
const SCREENS = {
  search: (p) => (x, y, w) => R(x, y, w, 230, 0, p.accent) + T(x + 28, y + 110, p.s1[0], 30, '#fff', { w: 800 }) + T(x + 28, y + 146, p.s1[1], 17, 'rgba(255,255,255,.85)', { w: 500 }) +
    R(x + 24, y + 186, w - 48, 64, 18, '#fff', 'stroke="#e5e7ee" stroke-width="2"') + C(x + 56, y + 218, 10, 'none', `stroke="${p.accent}" stroke-width="4"`) + T(x + 80, y + 225, p.s1[2], 18, '#9097a6', { w: 500 }) +
    [0, 1, 2].map((i) => R(x + 24 + i * ((w - 48) / 3 + 0), y + 280, (w - 48) / 3 - 10, 110, 16, ['#f2f0ff', '#fff2ea', '#eaf6ff'][i]) + T(x + 40 + i * ((w - 48) / 3), y + 370, p.s1[3 + i], 16, '#3a3f4c', { w: 700 })).join('') +
    T(x + 24, y + 440, p.s1[6], 20, '#151821', { w: 800 }) +
    [0, 1].map((i) => R(x + 24, y + 466 + i * 132, w - 48, 116, 18, '#f6f7fb') + R(x + 36, y + 478 + i * 132, 92, 92, 14, ['url(#g1)', 'url(#g2)'][i]) +
      R(x + 144, y + 496 + i * 132, 150, 14, 7, '#2b303b') + R(x + 144, y + 522 + i * 132, 110, 12, 6, '#b3b8c4') + R(x + 144, y + 548 + i * 132, 70, 14, 7, p.accent)).join(''),
  list: (p) => (x, y, w) => T(x + 24, y + 90, p.s2[0], 24, '#151821', { w: 800 }) + T(x + 24, y + 120, p.s2[1], 15, '#8a90a0', { w: 500 }) +
    [0, 1, 2, 3].map((i) => R(x + 24, y + 150 + i * 150, w - 48, 136, 18, '#ffffff', 'stroke="#eceef3" stroke-width="2"') + R(x + 24, y + 150 + i * 150, 120, 136, 18, ['url(#g1)', 'url(#g2)', 'url(#g3)', 'url(#g1)'][i]) +
      R(x + 160, y + 176 + i * 150, 120, 14, 7, '#2b303b') + R(x + 160, y + 202 + i * 150, 90, 12, 6, '#b3b8c4') +
      T(x + w - 40, y + 262 + i * 150, p.s2[2 + i], 18, p.accent, { w: 800, anchor: 'end' })).join(''),
  checkout: (p) => (x, y, w, h) => T(x + 24, y + 90, p.s3[0], 24, '#151821', { w: 800 }) +
    [0, 1, 2].map((i) => C(x + 50 + i * ((w - 100) / 2), y + 140, 18, i < 2 ? p.accent : '#e3e5ec') + T(x + 50 + i * ((w - 100) / 2), y + 147, String(i + 1), 16, i < 2 ? '#fff' : '#8a90a0', { w: 800, anchor: 'middle' })).join('') +
    L(x + 70, y + 140, x + w / 2 - 22, y + 140, p.accent, 4) + L(x + w / 2 + 22, y + 140, x + w - 70, y + 140, '#e3e5ec', 4) +
    R(x + 24, y + 190, w - 48, 200, 20, 'url(#g2)') + T(x + 48, y + 350, p.s3[1], 22, '#fff', { w: 800 }) +
    [0, 1, 2].map((i) => R(x + 24, y + 410 + i * 64, w - 48, 52, 12, '#f6f7fb') + T(x + 44, y + 443 + i * 64, p.s3[2 + i], 16, '#4a5060', { w: 600 })).join('') +
    R(x + 24, h + y - 110, w - 48, 66, 20, p.accent) + T(x + w / 2, h + y - 68, p.s3[5], 20, '#fff', { w: 800, anchor: 'middle' }),
  feed: (p) => (x, y, w) => T(x + 24, y + 90, p.s1[0], 24, '#151821', { w: 800 }) +
    R(x + 24, y + 116, w - 48, 150, 22, p.accent) + T(x + 48, y + 170, p.s1[1], 18, 'rgba(255,255,255,.85)', { w: 600 }) + T(x + 48, y + 222, p.s1[2], 36, '#fff', { w: 800 }) +
    [0, 1].map((i) => R(x + 24, y + 290 + i * 250, w - 48, 232, 20, '#f6f7fb') + C(x + 58, y + 326 + i * 250, 18, ['#ffb48a', '#9ec5ff'][i]) +
      R(x + 86, y + 316 + i * 250, 100, 12, 6, '#2b303b') + R(x + 86, y + 334 + i * 250, 60, 10, 5, '#b3b8c4') +
      R(x + 40, y + 362 + i * 250, w - 80, 110, 14, ['url(#g1)', 'url(#g3)'][i]) + T(x + 40, y + 500 + i * 250, p.s1[3 + i], 15, '#4a5060', { w: 600 })).join(''),
  bank: (p) => (x, y, w) => T(x + 24, y + 90, p.s2[0], 22, '#151821', { w: 800 }) + R(x + 24, y + 116, w - 48, 170, 24, '#151821') +
    T(x + 48, y + 166, p.s2[1], 16, '#9aa3b5', { w: 600 }) + T(x + 48, y + 226, p.s2[2], 34, '#fff', { w: 800 }) +
    [0, 1, 2, 3].map((i) => R(x + 24 + (i % 2) * ((w - 48) / 2 + 6), y + 306 + Math.floor(i / 2) * 120, (w - 48) / 2 - 6, 108, 18, '#f3f4f8') +
      T(x + 44 + (i % 2) * ((w - 48) / 2 + 6), y + 370 + Math.floor(i / 2) * 120, p.s2[3 + i], 17, '#2b303b', { w: 700 })).join('') +
    T(x + 24, y + 580, p.s2[7], 18, '#151821', { w: 800 }) + [0, 1, 2].map((i) => R(x + 24, y + 600 + i * 58, w - 48, 48, 12, '#ffffff', 'stroke="#eceef3" stroke-width="2"')).join(''),
  bankLarge: (p) => (x, y, w) => T(x + 24, y + 100, p.s3[0], 34, '#151821', { w: 800 }) +
    R(x + 24, y + 130, w - 48, 200, 26, p.accent) + T(x + 48, y + 196, p.s3[1], 26, '#fff', { w: 700 }) + T(x + 48, y + 280, p.s3[2], 46, '#fff', { w: 800 }) +
    [0, 1, 2].map((i) => R(x + 24, y + 356 + i * 112, w - 48, 98, 22, '#151821') + T(x + 52, y + 418 + i * 112, p.s3[3 + i], 30, '#fff', { w: 800 })).join('') +
    T(x + w / 2, y + 740, p.s3[6], 20, '#4a5060', { w: 700, anchor: 'middle' }),
};
function mobileScreens(p) {
  const kinds = p.screens;
  const W = 330, H = 690;
  const xs = [250, 635, 1020];
  const body = R(0, 0, 1600, 1000, 0, 'url(#bg)') + C(1380, 160, 220, 'rgba(255,255,255,.18)') + C(180, 900, 260, 'rgba(255,255,255,.14)') +
    kinds.map((k, i) => phone(xs[i], i === 1 ? 120 : 190, W, H, SCREENS[k](p), p)).join('') +
    (p.caption ? R(64, 64, 360, 56, 28, 'rgba(255,255,255,.9)') + T(244, 100, p.caption, 20, '#151821', { w: 800, anchor: 'middle' }) : '');
  const defs = grad('bg', p.bg1, p.bg2) + SHADOW + grad('g1', p.g1[0], p.g1[1]) + grad('g2', p.g2[0], p.g2[1]) + grad('g3', p.g3[0], p.g3[1]);
  return svg(1600, 1000, body, defs);
}

function designSystem(p) {
  const sw = p.colors.map((c, i) => R(140 + i * 168, 200, 150, 190, 18, c[0]) + T(160 + i * 168, 350, c[1], 18, c[2] ?? '#fff', { w: 800 }) + T(160 + i * 168, 374, c[0].toUpperCase(), 14, c[2] ?? 'rgba(255,255,255,.8)', { w: 600, font: MONO })).join('');
  const type = [['Display', 64], ['Title', 40], ['Body', 24], ['Caption', 16]].map((t, i) =>
    T(140, 520 + [0, 70, 125, 170][i], `${t[0]} · ${t[1]}`, t[1] * 0.62 + 6, '#151821', { w: [800, 700, 500, 500][i] })).join('');
  const body = R(0, 0, 1600, 1000, 0, '#f4f2ee') + T(140, 140, p.title, 44, '#151821', { w: 800 }) + T(140, 172, p.sub, 18, '#7b8190', { w: 500, font: MONO }) + sw +
    R(120, 430, 640, 330, 22, '#ffffff') + T(140, 470, 'Typography', 16, '#7b8190', { w: 700, font: MONO }) + type +
    R(790, 430, 690, 330, 22, '#ffffff') + T(810, 470, 'Components', 16, '#7b8190', { w: 700, font: MONO }) +
    R(810, 500, 190, 60, 16, p.accent) + T(905, 538, p.btn[0], 19, '#fff', { w: 700, anchor: 'middle' }) +
    R(1015, 500, 190, 60, 16, '#ffffff', `stroke="${p.accent}" stroke-width="3"`) + T(1110, 538, p.btn[1], 19, p.accent, { w: 700, anchor: 'middle' }) +
    R(1220, 500, 120, 60, 30, '#e9e7f8') + C(1310, 530, 22, p.accent) +
    R(810, 586, 530, 60, 14, '#f6f6f9', 'stroke="#dcdde5" stroke-width="2"') + T(834, 623, p.input, 18, '#9097a6', { w: 500 }) +
    p.chips.map((c, i) => R(810 + i * 132, 672, 120, 44, 22, i === 0 ? '#151821' : '#efeff4') + T(870 + i * 132, 700, c, 16, i === 0 ? '#fff' : '#4a5060', { w: 700, anchor: 'middle' })).join('') +
    R(1360, 586, 100, 130, 18, 'url(#g1)') +
    R(120, 790, 1360, 120, 22, '#151821') + p.tokens.map((t, i) => T(160 + i * 330, 838, t[0], 15, '#8b93a7', { w: 600, font: MONO }) + T(160 + i * 330, 876, t[1], 26, '#fff', { w: 800 })).join('');
  return svg(1600, 1000, body, grad('g1', p.colors[0][0], p.colors[2][0]));
}

function brandBoard(p) {
  const mark = (x, y, s, c) => `<path d="M${x} ${y} h${s} l${-s * 0.42} ${s * 0.5} l${s * 0.42} ${s * 0.5} h${-s} l${s * 0.42} ${-s * 0.5} z" fill="${c}"/>`;
  const body = R(0, 0, 1600, 1000, 0, p.paper) +
    R(80, 80, 700, 840, 28, p.primary) + mark(300, 260, 260, p.paper) + T(430, 680, p.name, 64, p.paper, { w: 800, anchor: 'middle' }) + T(430, 724, p.tagline, 22, p.paper, { w: 500, anchor: 'middle', extra: 'opacity=".8"' }) +
    R(820, 80, 700, 400, 28, '#ffffff') + T(860, 140, 'Color', 18, '#7b8190', { w: 700, font: MONO }) +
    p.colors.map((c, i) => C(920 + i * 150, 290, 62, c[0], c[0] === '#ffffff' ? 'stroke="#ddd" stroke-width="2"' : '') + T(920 + i * 150, 395, c[1], 17, '#2b303b', { w: 700, anchor: 'middle' }) + T(920 + i * 150, 420, c[0].toUpperCase(), 14, '#8a90a0', { w: 600, anchor: 'middle', font: MONO })).join('') +
    R(820, 520, 335, 400, 28, p.secondary) +
    `<path d="M905 610 h165 l-18 250 a20 20 0 0 1 -20 18 h-89 a20 20 0 0 1 -20 -18 z" fill="${p.paper}"/>` + R(890, 590, 195, 34, 10, p.primary) + mark(950, 700, 75, p.primary) +
    R(1185, 520, 335, 400, 28, '#ffffff') + T(1225, 590, 'Aa', 120, p.primary, { w: 800 }) + T(1225, 650, p.font, 22, '#2b303b', { w: 700 }) +
    T(1225, 690, '가나다 ABC 123', 22, '#7b8190', { w: 500 }) + R(1225, 760, 255, 54, 27, p.primary) + T(1352, 795, p.cta, 18, p.paper, { w: 700, anchor: 'middle' });
  return svg(1600, 1000, body);
}

function poster(p) {
  const body = R(0, 0, 1600, 1000, 0, 'url(#bg)') + C(1250, 300, 330, 'rgba(255,255,255,.16)') + C(1450, 820, 180, 'rgba(255,255,255,.12)') +
    T(110, 170, p.kicker, 24, 'rgba(255,255,255,.85)', { w: 700, font: MONO, extra: 'letter-spacing="6"' }) +
    p.headline.map((l, i) => T(104, 300 + i * 118, l, 110, '#ffffff', { w: 800, extra: 'letter-spacing="-4"' })).join('') +
    T(110, 600, p.sub, 30, 'rgba(255,255,255,.9)', { w: 500 }) +
    R(110, 660, 300, 76, 38, '#ffffff') + T(260, 709, p.cta, 26, p.ink, { w: 800, anchor: 'middle' }) +
    `<g transform="translate(1110 140) rotate(8)">` + R(70, 0, 120, 70, 18, p.ink) + R(40, 60, 180, 120, 40, p.bottle2) +
    R(0, 150, 260, 560, 80, 'url(#gb)') + R(30, 330, 200, 200, 24, '#ffffff', 'opacity=".92"') + T(130, 420, p.label[0], 32, p.ink, { w: 800, anchor: 'middle' }) + T(130, 470, p.label[1], 20, p.ink, { w: 600, anchor: 'middle' }) + '</g>' +
    p.badges.map((b, i) => R(110 + i * 300, 830, 280, 90, 22, 'rgba(255,255,255,.16)') + T(140 + i * 300, 885, b, 26, '#fff', { w: 700 })).join('');
  return svg(1600, 1000, body, grad('bg', p.bg1, p.bg2) + grad('gb', p.bottle1, p.bottle2, 0, 1));
}

function growthChart(p) {
  const up = p.up.map((v, i) => [180 + i * 104, 760 - v * 4.4]);
  const dn = p.down.map((v, i) => [180 + i * 104, 760 - v * 4.4]);
  const body = R(0, 0, 1600, 1000, 0, '#f3f5f9') + R(100, 80, 1400, 840, 28, '#ffffff') +
    T(160, 160, p.title, 36, '#151821', { w: 800 }) + T(160, 196, p.sub, 18, '#7b8190', { w: 500, font: MONO }) +
    p.legend.map((l, i) => R(1000 + i * 230, 136, 20, 20, 6, i ? p.c2 : p.c1) + T(1030 + i * 230, 153, l, 18, '#3a3f4c', { w: 700 })).join('') +
    [0, 1, 2, 3, 4].map((i) => L(160, 320 + i * 110, 1440, 320 + i * 110, '#eef0f4', 2) + T(150, 326 + i * 110, String(100 - i * 25), 14, '#a0a6b4', { w: 600, anchor: 'end', font: MONO })).join('') +
    `<path d="${smooth(up)}" fill="none" stroke="${p.c1}" stroke-width="7"/><path d="${smooth(dn)}" fill="none" stroke="${p.c2}" stroke-width="7" stroke-dasharray="2 14"/>` +
    up.map((q) => C(q[0], q[1], 7, '#fff', `stroke="${p.c1}" stroke-width="4"`)).join('') +
    R(up[up.length - 1][0] - 260, up[up.length - 1][1] - 96, 240, 70, 16, p.c1) + T(up[up.length - 1][0] - 140, up[up.length - 1][1] - 52, p.note, 24, '#fff', { w: 800, anchor: 'middle' }) +
    p.months.map((m, i) => T(180 + i * 104, 806, m, 15, '#8a90a0', { w: 600, anchor: 'middle', font: MONO })).join('') +
    p.kpis.map((k, i) => R(160 + i * 330, 836, 310, 60, 14, '#f6f7fb') + T(180 + i * 330, 874, k, 19, '#2b303b', { w: 700 })).join('');
  return svg(1600, 1000, body);
}

function journey(p) {
  const nd = (x, y, w, label, sub, fill, tc = '#151821') => R(x, y, w, 96, 18, fill, 'stroke="#e1e4ec" stroke-width="2"') + T(x + 22, y + 42, label, 20, tc, { w: 800 }) + T(x + 22, y + 72, sub, 15, tc === '#fff' ? 'rgba(255,255,255,.8)' : '#7b8190', { w: 600, font: MONO });
  const ar = (d) => `<path d="${d}" fill="none" stroke="#b8bfcc" stroke-width="3" marker-end="url(#ar)"/>`;
  const dots = Array.from({ length: 28 * 16 }, (_, i) => C(140 + (i % 28) * 48, 160 + Math.floor(i / 28) * 46, 1.6, '#dfe3ea')).join('');
  const inner = dots + T(150, 190, p.title, 28, '#151821', { w: 800 }) +
    nd(150, 260, 250, p.n[0][0], p.n[0][1], p.accent, '#fff') + ar('M402 308 H470') +
    nd(475, 260, 230, p.n[1][0], p.n[1][1], '#ffffff') + ar('M707 308 H770') +
    `<path d="M775 308 l40 -40 l40 40 l-40 40 z" fill="#fff4d6" stroke="#f0c14b" stroke-width="3"/>` + T(815, 380, p.branch, 15, '#a07a12', { w: 700, anchor: 'middle' }) +
    ar('M855 308 C 900 308, 900 200, 950 200') + ar('M855 308 C 900 308, 900 430, 950 430') +
    nd(955, 152, 250, p.n[2][0], p.n[2][1], '#ffffff') + nd(955, 382, 250, p.n[3][0], p.n[3][1], '#ffffff') +
    ar('M1207 200 C 1250 200, 1250 300, 1290 305') + ar('M1207 430 C 1250 430, 1250 320, 1290 312') +
    nd(1295, 260, 160, p.n[4][0], p.n[4][1], '#151821', '#fff') +
    R(150, 560, 1300, 300, 22, '#ffffff', 'stroke="#e1e4ec" stroke-width="2"') + T(180, 610, p.tableTitle, 20, '#151821', { w: 800 }) +
    p.table.map((r, i) => T(180, 670 + i * 56, r[0], 18, '#4a5060', { w: 600 }) + R(560, 650 + i * 56, 760 * r[1], 26, 13, i === 0 ? p.accent : '#d9dde6') + T(1340, 670 + i * 56, r[2], 18, '#151821', { w: 800, anchor: 'end', font: MONO })).join('');
  const defs = grad('bg', p.bg1, p.bg2) + SHADOW + `<marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#b8bfcc"/></marker>`;
  return svg(1600, 1000, frame(p, inner, { title: p.url }), defs);
}

function pricing(p) {
  const cards = p.plans.map((pl, i) => {
    const x = 170 + i * 430, hi = i === 1;
    return R(x, hi ? 230 : 260, 390, hi ? 600 : 560, 24, hi ? p.accent : '#ffffff', hi ? '' : 'stroke="#e3e6ee" stroke-width="2"') +
      T(x + 36, (hi ? 300 : 330), pl[0], 26, hi ? '#fff' : '#151821', { w: 800 }) +
      T(x + 36, (hi ? 380 : 410), pl[1], 54, hi ? '#fff' : '#151821', { w: 800 }) + T(x + 36, (hi ? 416 : 446), pl[2], 17, hi ? 'rgba(255,255,255,.8)' : '#8a90a0', { w: 600 }) +
      pl[3].map((f, j) => C(x + 46, (hi ? 480 : 510) + j * 50, 10, hi ? '#fff' : p.accent) + T(x + 70, (hi ? 487 : 517) + j * 50, f, 18, hi ? '#fff' : '#3a3f4c', { w: 600 })).join('') +
      R(x + 36, (hi ? 740 : 740), 318, 60, 18, hi ? '#ffffff' : '#f2f3f7') + T(x + 195, 778, pl[4], 19, hi ? p.accent : '#3a3f4c', { w: 800, anchor: 'middle' });
  }).join('');
  const inner = T(800, 200, p.title, 34, '#151821', { w: 800, anchor: 'middle' }) + cards +
    (p.ribbon ? R(640, 210, 320, 40, 20, '#151821') + T(800, 237, p.ribbon, 16, '#fff', { w: 800, anchor: 'middle' }) : '');
  return svg(1600, 1000, frame(p, inner, { title: p.url }), grad('bg', p.bg1, p.bg2) + SHADOW);
}

function kanban(p) {
  const cols = p.cols.map((c, i) => {
    const x = 150 + i * 330;
    return R(x, 210, 310, 680, 20, '#f4f5f9') + T(x + 24, 256, c[0], 20, '#151821', { w: 800 }) + R(x + 250, 236, 40, 28, 14, '#e3e6ee') + T(x + 270, 256, String(c[1].length), 15, '#5f6676', { w: 800, anchor: 'middle' }) +
      c[1].map((card, j) => R(x + 16, 290 + j * 148, 278, 132, 16, '#ffffff', 'stroke="#e6e8ef" stroke-width="2"') + R(x + 36, 310 + j * 148, 76, 22, 11, card[1]) +
        T(x + 36, 366 + j * 148, card[0], 18, '#2b303b', { w: 700 }) + R(x + 36, 384 + j * 148, 150, 10, 5, '#d5d9e2') + C(x + 266, 396 + j * 148, 14, ['#ffb48a', '#9ec5ff', '#b6e3c6'][j % 3])).join('');
  }).join('');
  const inner = T(150, 186, p.title, 28, '#151821', { w: 800 }) + cols;
  return svg(1600, 1000, frame(p, inner, { title: p.url }), grad('bg', p.bg1, p.bg2) + SHADOW);
}

function roadmap(p) {
  const qx = (q) => 330 + q * 280;
  const rows = p.streams.map((s, i) => {
    const y = 300 + i * 130;
    return T(150, y + 44, s[0], 20, '#151821', { w: 800 }) + T(150, y + 70, s[1], 15, '#8a90a0', { w: 600, font: MONO }) +
      s[2].map((b) => R(qx(b[0]), y + 14, b[1] * 280 - 16, 64, 16, b[3] ?? s[3]) + T(qx(b[0]) + 20, y + 54, b[2], 18, '#fff', { w: 700 })).join('');
  }).join('');
  const inner = T(150, 196, p.title, 30, '#151821', { w: 800 }) +
    p.quarters.map((q, i) => R(qx(i), 230, 264, 40, 12, '#f2f3f7') + T(qx(i) + 132, 257, q, 17, '#5f6676', { w: 800, anchor: 'middle', font: MONO }) + L(qx(i) - 8, 280, qx(i) - 8, 860, '#eef0f4', 2)).join('') +
    rows + L(qx(p.today), 270, qx(p.today), 870, p.accent, 3, 'stroke-dasharray="6 8"') + R(qx(p.today) - 50, 860, 100, 34, 17, p.accent) + T(qx(p.today), 883, 'Today', 15, '#fff', { w: 800, anchor: 'middle' }) +
    p.milestones.map((m) => `<path d="M${qx(m[0])} ${m[1] - 16} l16 16 l-16 16 l-16 -16 z" fill="#151821"/>` + T(qx(m[0]) + 24, m[1] + 6, m[2], 15, '#151821', { w: 700 })).join('');
  return svg(1600, 1000, frame(p, inner, { title: p.url }), grad('bg', p.bg1, p.bg2) + SHADOW);
}

// ───────────────── 아바타 (투명 배경 · 흰 테두리 스티커 스타일) ─────────────────
function avatar(p) {
  const shoulders = 'M84 600 C 92 470, 196 428, 300 428 C 404 428, 508 470, 516 600 Z';
  const hair = {
    short: 'M178 262 C 168 140, 240 92, 306 94 C 386 96, 438 150, 424 262 C 410 206, 372 178, 330 174 C 286 170, 226 186, 178 262 Z',
    bob: 'M168 300 C 150 150, 236 86, 306 88 C 392 90, 456 150, 434 300 C 432 360, 420 400, 404 420 L 398 250 C 360 210, 260 200, 202 250 L 196 420 C 180 400, 168 360, 168 300 Z',
    bun: 'M180 258 C 172 150, 240 100, 304 100 C 380 100, 432 150, 422 258 C 404 196, 360 172, 300 172 C 244 172, 198 196, 180 258 Z',
    curly: 'M176 268 C 150 150, 236 84, 306 86 C 390 88, 456 152, 426 268 C 410 210, 374 184, 302 182 C 236 180, 196 206, 176 268 Z',
  }[p.hair];
  const extra = {
    bun: C(300, 92, 52, p.hairColor),
    curly: [[196, 196], [230, 140], [282, 108], [340, 110], [392, 146], [420, 200], [180, 250], [432, 252]].map(([x, y]) => C(x, y, 40, p.hairColor)).join(''),
    bob: '', short: '',
  }[p.hair];
  const back = p.hair === 'bob' ? '' : '';
  const shapes = (fillMode) => {
    const f = (c) => (fillMode ? c : '#ffffff');
    return `<path d="${shoulders}" fill="${f(p.shirt)}"/>` + R(258, 350, 84, 104, 36, f(p.skinShade)) +
      `<ellipse cx="182" cy="282" rx="24" ry="34" fill="${f(p.skin)}"/><ellipse cx="418" cy="282" rx="24" ry="34" fill="${f(p.skin)}"/>` +
      `<ellipse cx="300" cy="262" rx="120" ry="140" fill="${f(p.skin)}"/>` +
      (extra ? extra.replace(/fill="[^"]+"/g, `fill="${f(p.hairColor)}"`) : '') + `<path d="${hair}" fill="${f(p.hairColor)}"/>`;
  };
  const face =
    `<path d="M300 446 L262 470 L300 520 L338 470 Z" fill="${p.collar}"/>` +
    `<ellipse cx="252" cy="282" rx="11" ry="14" fill="#1d1d22"/><ellipse cx="348" cy="282" rx="11" ry="14" fill="#1d1d22"/>` +
    `<path d="M230 246 q22 -14 44 -2" stroke="${p.hairColor}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M326 244 q22 -12 44 2" stroke="${p.hairColor}" stroke-width="9" fill="none" stroke-linecap="round"/>` +
    `<path d="M296 300 q-6 18 6 22" stroke="${p.skinShade}" stroke-width="6" fill="none" stroke-linecap="round"/>` +
    `<path d="M262 342 q38 32 76 0" stroke="#1d1d22" stroke-width="8" fill="none" stroke-linecap="round"/>` +
    C(226, 322, 20, '#ff8a8a', 'opacity=".28"') + C(374, 322, 20, '#ff8a8a', 'opacity=".28"') +
    (p.glasses ? `<g fill="none" stroke="#1d1d22" stroke-width="6"><circle cx="252" cy="284" r="34"/><circle cx="348" cy="284" r="34"/><path d="M286 282 q14 -8 28 0"/></g>` : '') +
    (p.earring ? C(186, 318, 7, p.earring) + C(414, 318, 7, p.earring) : '');
  return svg(600, 600, `<g stroke="#ffffff" stroke-width="26" stroke-linejoin="round">${shapes(false)}</g>${shapes(true)}${back}${face}`);
}

// ───────────────── 페르소나별 이미지 ─────────────────
const ART = {
  // 개발 — 한지우
  'dev-avatar': avatar({ hair: 'short', hairColor: '#23201f', skin: '#f2c9a5', skinShade: '#e2b088', shirt: '#2b3a55', collar: '#f4f6fb', glasses: true }),
  'dev-settlement': architecture({
    bg1: '#1b2234', bg2: '#0f1320', accent: '#4f7cff', url: 'settle.payload.example', title: '정산 이벤트 파이프라인', sub: 'settlement-v2 · event driven',
    producers: [['결제 승인', 'payment.approved'], ['환불 · 취소', 'payment.refunded'], ['가맹점 수수료', 'fee.policy']],
    bus: ['Event Bus', 'Kafka · 12 topics'], core: ['정산 엔진', 'idempotent consumer', 'exactly-once · outbox'],
    consumers: [['원장 (Ledger)', 'PostgreSQL'], ['정산 리포트', 'ClickHouse'], ['지급 요청', 'bank-gateway']],
    footer: [['THROUGHPUT', '1.2억 건 / 월'], ['LATENCY p99', '180 ms'], ['SETTLEMENT', 'D+1 → 15분'], ['ERROR RATE', '−72%']],
  }),
  'dev-inventory': dashboard({
    bg1: '#dfe9ff', bg2: '#f4f7ff', accent: '#3b6cf6', accent2: '#c9d6fb', url: 'stock.moamarket.example', brand: 'moa', title: '실시간 재고 현황', cta: '동기화 상태',
    nav: ['재고', '주문', '창고', '알림', '설정'], kpis: [['반영 지연', '0.3s'], ['SKU', '48,210'], ['오늘 주문', '12,904'], ['품절 후 주문', '−91%']],
    chart: '재고 이벤트 처리량 (분당)', series: [42, 48, 46, 60, 58, 72, 70, 84, 80, 96, 102], listTitle: '창고별 상태',
    rows: [['수도권 1센터', '정상', '#28c840'], ['수도권 2센터', '정상', '#28c840'], ['충청 센터', '지연 0.8s', '#ffbd2e'], ['영남 센터', '정상', '#28c840'], ['호남 센터', '정상', '#28c840']],
    bars: [30, 42, 38, 55, 48, 62, 58, 70, 66, 74, 60, 78, 72, 84, 80, 90],
  }),
  'dev-platform': dashboard({
    bg1: '#e3f6ef', bg2: '#f5fbf8', accent: '#14a37f', accent2: '#bfe8da', url: 'runway.internal.example', brand: 'Runway', title: '서비스 카탈로그', cta: '+ 새 서비스',
    nav: ['서비스', '배포', '템플릿', '비용', '문서'], kpis: [['평균 배포 시간', '3분'], ['등록 서비스', '146'], ['주간 배포', '1,280'], ['온보딩', '1일']],
    chart: '주간 배포 횟수', series: [20, 26, 30, 34, 40, 52, 60, 66, 78, 90, 104], listTitle: '최근 배포',
    rows: [['checkout-api', 'v2.41', '#28c840'], ['search-indexer', 'v1.9', '#28c840'], ['coupon-batch', 'v0.12', '#ffbd2e'], ['ledger-sync', 'v3.2', '#28c840'], ['notify-worker', 'v1.4', '#28c840']],
    bars: [20, 24, 28, 26, 34, 40, 38, 46, 52, 50, 58, 64, 70, 68, 76, 82],
  }),
  'dev-oss': terminal({
    bg1: '#2a1f3d', bg2: '#120f1c', accent: '#b98cff', accent2: '#7ee0b8', title: 'zsh — kafkalens',
    lines: ['$ brew install kafkalens', '# ==> Installing kafkalens 2.3.0', '$ kafkalens lag --group settlement-v2', 'TOPIC                PART   LAG     RATE', 'payment.approved     0      12      4.1k/s', 'payment.approved     1      0       4.0k/s', 'payment.refunded     0      3       210/s', 'fee.policy           0      0       12/s', '! ✔ all consumers healthy (p99 lag 0.4s)', '$ kafkalens tail payment.refunded --json', '{"id":"rf_8812","amount":12900,"ok":true}'],
    badge: ['GitHub stars', '1.2k', '오픈소스 CLI · MIT'],
  }),

  // 디자인 — 윤서아
  'designer-avatar': avatar({ hair: 'bob', hairColor: '#3a2620', skin: '#f6d2b8', skinShade: '#e8b998', shirt: '#9c86f2', collar: '#f6f2ff', earring: '#ffcf5a' }),
  'des-travel': mobileScreens({
    bg1: '#7c6cf0', bg2: '#4fc3f7', accent: '#5b4ae6', caption: 'Booking flow · 7 → 3 steps', screens: ['search', 'list', 'checkout'],
    g1: ['#ffb37a', '#ff7aa2'], g2: ['#6fd3ff', '#5b4ae6'], g3: ['#9be7c4', '#3bb38a'],
    s1: ['어디로 떠날까요?', '오늘의 추천 여행지', '도시, 숙소, 액티비티 검색', '바다', '도시', '자연', '이번 주 특가'],
    s2: ['제주 · 2박', '12월 20일 – 22일 · 2명', '₩182,000', '₩214,000', '₩156,000', '₩239,000'],
    s3: ['예약 확인', '오션뷰 디럭스', '체크인 12.20 (금)', '성인 2명 · 조식 포함', '무료 취소 · 12.18까지', '결제하기'],
  }),
  'des-system': designSystem({
    title: '디자인 시스템 · 결', sub: 'gyeol design system v3 · 240 components', accent: '#5b4ae6',
    colors: [['#5b4ae6', 'Primary'], ['#ff7a59', 'Coral'], ['#14a37f', 'Mint'], ['#151821', 'Ink'], ['#f6c94c', 'Sun', '#151821'], ['#e9e7f8', 'Mist', '#151821'], ['#ffffff', 'Paper', '#151821']],
    btn: ['예약하기', '나중에'], input: '이메일 주소를 입력하세요', chips: ['전체', '숙소', '항공', '투어'],
    tokens: [['color.primary', '#5B4AE6'], ['radius.lg', '16px'], ['space.4', '16px'], ['type.title', '28 / 36']],
  }),
  'des-bank': mobileScreens({
    bg1: '#ffd36e', bg2: '#ff9f6e', accent: '#1d5bd8', caption: '시니어 모드 · 큰 글씨', screens: ['bank', 'bankLarge', 'bank'], screenBg: '#ffffff',
    g1: ['#ffd36e', '#ff9f6e'], g2: ['#9ec5ff', '#1d5bd8'], g3: ['#b6e3c6', '#14a37f'],
    s2: ['내 계좌', '온새미 입출금', '1,284,500원', '송금', '공과금', '적금', '카드', '최근 거래'],
    s3: ['보내기', '받는 분', '김OO 님', '10만 원', '20만 원', '직접 입력', '글씨 크기 · 아주 크게'],
  }),
  'des-brand': brandBoard({
    paper: '#f6efe4', primary: '#2f3b2a', secondary: '#c8a77a', name: '모래시계 커피', tagline: '천천히 내리는 한 잔', font: 'Pretendard ExtraBold', cta: '주문하기',
    colors: [['#2f3b2a', 'Forest'], ['#c8a77a', 'Sand'], ['#e46b4b', 'Clay'], ['#ffffff', 'Milk']],
  }),

  // 마케팅 — 최민혁
  'marketer-avatar': avatar({ hair: 'curly', hairColor: '#2b211c', skin: '#e8b98f', skinShade: '#d39f74', shirt: '#2f9e6e', collar: '#ecfaf3' }),
  'mkt-launch': poster({
    bg1: '#16a374', bg2: '#0b6b4f', ink: '#0d3b2c', bottle1: '#d7f7e8', bottle2: '#7fd8b3', kicker: 'NEW · GREEN BOTTLE',
    headline: ['한 병의', '휴식'], sub: '하루 중 가장 조용한 10분을 위한 허브 스파클링', cta: '지금 맛보기', label: ['REST', 'herb sparkling'],
    badges: ['1,200만 노출', '초기 판매 2.3배', '재구매 38%'],
  }),
  'mkt-performance': growthChart({
    title: '퍼포먼스 구조 개편 후 12개월', sub: 'ROAS · CAC · monthly', c1: '#16a374', c2: '#ff7a59', legend: ['ROAS', 'CAC'], note: 'ROAS 410%',
    up: [36, 38, 41, 45, 52, 58, 63, 70, 76, 82, 88, 94], down: [86, 84, 80, 74, 70, 66, 60, 56, 52, 50, 48, 46],
    months: ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
    kpis: ['ROAS 180% → 410%', 'CAC −46%', '신규 회원 +32만', '광고 예산 4.2억 / 년'],
  }),
  'mkt-crm': journey({
    bg1: '#e9f8f1', bg2: '#f6fcf9', accent: '#16a374', url: 'crm.greenbottle.example', title: '휴면 고객 리텐션 시나리오',
    n: [['구매 후 21일', 'trigger · no repurchase'], ['리마인드 메시지', 'push + 알림톡'], ['A · 리필 쿠폰', '10% · 7일'], ['B · 신제품 샘플', '체험팩'], ['재구매', 'goal']],
    branch: '반응 여부', tableTitle: '시나리오별 재구매율', table: [['A · 리필 쿠폰', 0.82, '31%'], ['B · 신제품 샘플', 0.66, '25%'], ['기존 (일괄 문자)', 0.32, '12%']],
  }),
  'mkt-community': mobileScreens({
    bg1: '#ffcf70', bg2: '#ff8f6b', accent: '#ff6a3d', caption: '30일 독서 챌린지', screens: ['feed', 'list', 'feed'],
    g1: ['#ffd3a8', '#ff8f6b'], g2: ['#c5b8ff', '#7d6bf0'], g3: ['#b6e3c6', '#16a374'],
    s1: ['함께 읽기', '오늘의 챌린지', '12일 연속!', '“문장 하나가 하루를 바꿔요”', '이번 주 완독 인증 32건'],
    s2: ['이번 달 랭킹', '참여자 5만 명', '42권', '38권', '35권', '31권'],
  }),

  // 기획 — 강유나
  'pm-avatar': avatar({ hair: 'bun', hairColor: '#2a1d18', skin: '#f4cfb0', skinShade: '#e3b28e', shirt: '#ff7a59', collar: '#fff4ef', glasses: false, earring: '#ffffff' }),
  'pm-clinic': mobileScreens({
    bg1: '#5cc8b4', bg2: '#2f80ed', accent: '#2f80ed', caption: '병원 예약 앱 · 0 → 1', screens: ['search', 'list', 'checkout'],
    g1: ['#9ee6d6', '#2fb79a'], g2: ['#9ec5ff', '#2f80ed'], g3: ['#ffd3a8', '#ff8f6b'],
    s1: ['어디가 불편하세요?', '가까운 병원을 바로 예약', '증상, 진료과, 병원 이름', '소아과', '내과', '치과', '오늘 진료 가능'],
    s2: ['내 주변 병원', '대기 없는 순 · 1km 이내', '대기 0명', '대기 2명', '대기 1명', '대기 0명'],
    s3: ['예약 확인', '바른내과의원', '12.20 (금) 오전 10:30', '진료과 · 내과', '문진표 작성 완료', '예약 확정'],
  }),
  'pm-pricing': pricing({
    bg1: '#ffe3d6', bg2: '#fff6f1', accent: '#ff6a3d', url: 'care.example/pricing', title: '구독 요금제 개편', ribbon: '가장 많이 선택',
    plans: [['Basic', '무료', '기본 예약', ['병원 예약', '진료 알림', '처방 기록'], '현재 플랜'], ['Plus', '₩4,900', '/ 월 · 가족 4인', ['가족 계정', '우선 예약', '비대면 상담 2회', '건강 리포트'], '시작하기'], ['Clinic', '맞춤형', '병원용', ['예약 관리', '대기열 연동', 'CRM'], '문의하기']],
  }),
  'pm-backoffice': kanban({
    bg1: '#e4ecff', bg2: '#f6f8ff', accent: '#2f80ed', url: 'ops.care.example', title: '운영 요청 자동화 · 백오피스',
    cols: [['접수', [['예약 변경 요청', '#ffe1d6'], ['병원 정보 수정', '#dbe8ff'], ['환불 문의', '#ffe1d6'], ['리뷰 신고', '#e3f5ea']]], ['자동 분류', [['예약 변경 → 병원 API', '#dbe8ff'], ['환불 → 결제팀', '#ffe1d6'], ['정보 수정 → 승인 대기', '#e3f5ea']]], ['처리 중', [['리뷰 검토', '#e3f5ea'], ['정산 확인', '#dbe8ff']]], ['완료', [['평균 처리 4시간', '#e3f5ea'], ['수기 작업 −63%', '#dbe8ff'], ['CS 만족도 4.7', '#ffe1d6']]]],
  }),
  'pm-okr': roadmap({
    bg1: '#efe8ff', bg2: '#f8f5ff', accent: '#7d5cf0', url: 'roadmap.care.example', title: '2026 제품 로드맵 · OKR',
    quarters: ['Q1', 'Q2', 'Q3', 'Q4'], today: 2.4,
    streams: [['예약 경험', 'O1 · 예약 완료율', [[0, 1.4, '문진표 간소화'], [1.5, 1.5, '대기열 실시간 연동']], '#7d5cf0'], ['구독', 'O2 · 유료 전환', [[0.3, 1.2, 'Plus 요금제'], [1.6, 1.4, '가족 공유']], '#ff7a59'], ['병원 파트너', 'O3 · 파트너 수', [[0, 2, '병원용 대시보드'], [2.1, 1.6, 'CRM 연동']], '#2f80ed'], ['운영', 'O4 · 처리 시간', [[0.8, 1.6, '요청 자동 분류'], [2.5, 1.3, '셀프 서비스']], '#14a37f']],
    milestones: [[1.45, 290, '앱 2.0 출시'], [3.0, 290, '병원 1,000곳']],
  }),
};

await mkdir(OUT, { recursive: true });
for (const [name, content] of Object.entries(ART)) {
  await writeFile(new URL(`${name}.svg`, OUT), content);
}
console.log(`samples/assets — ${Object.keys(ART).length}개 생성`);
