// 문서 · 내 템플릿을 어디에 저장할지 — 로그인하면 내 계정(서버), 아니면 이 브라우저(IndexedDB).
// 로그인 전에 만든 문서는 이 브라우저에 그대로 남고, 원하면 계정으로 옮길 수 있습니다.
import * as store from './store.js';
import * as cloud from './cloud.js';
import { uid } from './ui.js';

export const signedIn = () => Boolean(cloud.session.user);

const localMeta = (d) => ({
  id: d.id, name: d.name, template: d.template, schema: d.schema,
  person: typeof d.data?.name === 'string' ? d.data.name.trim().slice(0, 40) : '',
  createdAt: d.createdAt, updatedAt: d.updatedAt, where: 'local',
});
const withoutWhere = ({ where, ...rest }) => rest;
const forLocal = ({ where, rev, ...rest }) => rest;

export const docs = {
  /** → { cloud: 메타[], local: 메타[], error } (계정 목록을 못 불러와도 이 브라우저 문서는 보여 줌) */
  async list() {
    const local = (await store.docs.all()).map(localMeta);
    let remote = [];
    let error = null;
    if (signedIn()) {
      try { remote = (await cloud.listDocs()).map((m) => ({ ...m, where: 'cloud' })); } catch (e) { error = e; }
    }
    const byTime = (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
    return { cloud: remote.sort(byTime), local: local.sort(byTime), error };
  },

  /** → { doc, where } | null. where를 모르면 이 브라우저 → 계정 순으로 찾음 */
  async get(id, where) {
    if (where !== 'cloud') {
      const d = await store.docs.get(id);
      if (d) return { doc: d, where: 'local' };
    }
    if (where !== 'local' && signedIn()) {
      const d = await cloud.getDoc(id);
      if (d) return { doc: d, where: 'cloud' };
    }
    return null;
  },

  /** 새 문서 → 저장한 위치 */
  async create(doc) {
    if (signedIn()) {
      const meta = await cloud.saveDoc(doc, { baseRev: 0 });
      doc.rev = meta.rev;
      return 'cloud';
    }
    await store.docs.put(forLocal(doc));
    return 'local';
  },

  async save(doc, where, opts) {
    if (where === 'cloud') {
      const meta = await cloud.saveDoc(doc, opts);
      doc.rev = meta.rev;
      doc.updatedAt = meta.updatedAt;
      return meta;
    }
    await store.docs.put(forLocal(doc));
    return null;
  },

  del: (id, where) => (where === 'cloud' ? cloud.deleteDoc(id) : store.docs.del(id)),

  /** 이 브라우저의 문서 하나를 계정으로 옮김 (이 브라우저의 내 템플릿을 쓰면 템플릿도 계정에 복사) → 옮긴 문서 */
  async moveToCloud(doc) {
    const tpl = await store.templates.get(doc.template);
    if (tpl && !(await cloud.getTemplate(tpl.id))) await cloud.putTemplate(tpl);
    const moved = await uploadNew(doc);
    await store.docs.del(doc.id);
    return moved;
  },
};

/** 계정에 새 문서로 올림. 같은 ID가 이미 있으면 새 ID로 */
async function uploadNew(doc) {
  const copy = forLocal(structuredClone(doc));
  try {
    copy.rev = (await cloud.saveDoc(copy, { baseRev: 0 })).rev;
  } catch (e) {
    if (e.code !== 'conflict') throw e;
    copy.id = uid('d-');
    copy.rev = (await cloud.saveDoc(copy, { baseRev: 0 })).rev;
  }
  return copy;
}

/** 이 브라우저의 문서 · 템플릿을 모두 계정으로 옮김 → { docs, templates } 옮긴 개수 */
export async function moveAllToCloud(onProgress = () => {}) {
  const [ds, ts] = await Promise.all([store.docs.all(), store.templates.all()]);
  const total = ds.length + ts.length;
  let n = 0;
  for (const t of ts) {
    // 문서 하나를 옮길 때 계정에 복사해 둔 템플릿은 이미 있음 → 계정 것을 덮어쓰지 않고 이 브라우저 사본만 정리
    if (!(await cloud.getTemplate(t.id))) await cloud.putTemplate(t);
    await store.templates.del(t.id);
    onProgress(++n, total);
  }
  for (const d of ds) {
    await uploadNew(d);
    await store.docs.del(d.id);
    onProgress(++n, total);
  }
  return { docs: ds.length, templates: ts.length };
}

export const templates = {
  /** 내 템플릿 전체 (계정 + 이 브라우저, 같은 ID면 계정 것) — 각 항목에 where */
  async all() {
    const local = (await store.templates.all()).map((t) => ({ ...t, where: 'local' }));
    if (!signedIn()) return local;
    let remote = [];
    try { remote = (await cloud.listTemplates()).map((t) => ({ ...t, where: 'cloud' })); } catch (e) { console.error(e); }
    const ids = new Set(remote.map((t) => t.id));
    return [...remote, ...local.filter((t) => !ids.has(t.id))];
  },

  async get(id) {
    if (signedIn()) {
      const t = await cloud.getTemplate(id).catch(() => null);
      if (t) return { ...t, where: 'cloud' };
    }
    const t = await store.templates.get(id);
    return t ? { ...t, where: 'local' } : null;
  },

  /** 저장 → 저장한 위치. 원래 있던 곳에 저장하고, 새 템플릿은 로그인 상태면 계정에 */
  async put(t) {
    const where = t.where ?? (signedIn() ? 'cloud' : 'local');
    if (where === 'cloud') await cloud.putTemplate(withoutWhere(t));
    else await store.templates.put(withoutWhere(t));
    return where;
  },

  del: (t) => (t.where === 'cloud' ? cloud.deleteTemplate(t.id) : store.templates.del(t.id)),
};
