// A4 미리보기 — 샌드박스 iframe(스크립트 실행 불가)에 렌더링하고, 화면 폭에 맞춰 축소, 넘친 페이지를 찾습니다.
import { h } from './ui.js';

const PAGE_PX = (210 * 96) / 25.4; // A4 폭 (CSS px)

export class Preview {
  constructor(host, { mini = false } = {}) {
    this.host = host;
    this.mini = mini;
    // allow-same-origin: 부모가 DOM을 읽어 축소 · 넘침 검사 / allow-modals: 인쇄 대화상자
    // allow-scripts 는 주지 않으므로 공유 템플릿에 스크립트가 있어도 실행되지 않습니다.
    this.frame = h('iframe', { class: 'preview-frame', sandbox: 'allow-same-origin allow-modals', title: '미리보기', tabindex: mini ? '-1' : '0' });
    host.append(this.frame);
    this.seq = 0;
    if (!mini) {
      this.ro = new ResizeObserver(() => this.fit());
      this.ro.observe(host);
    }
  }

  get doc() { return this.frame.contentDocument; }

  /** HTML 표시 → 넘친 페이지 번호 배열 */
  async show(html) {
    const seq = ++this.seq;
    const y = this.doc?.scrollingElement?.scrollTop ?? 0;
    await new Promise((resolve) => { this.frame.onload = resolve; this.frame.srcdoc = html; });
    if (seq !== this.seq || !this.doc) return [];
    await Promise.race([this.doc.fonts?.ready, new Promise((r) => setTimeout(r, 1500))]);
    if (seq !== this.seq || !this.doc) return []; // 기다리는 사이 다른 내용이 들어왔거나 미리보기가 닫힘
    await Promise.all([...this.doc.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    if (seq !== this.seq || !this.doc) return [];
    this.fit();
    if (this.doc.scrollingElement) this.doc.scrollingElement.scrollTop = y;
    return this.checkOverflow();
  }

  fit() {
    const doc = this.doc;
    if (!doc?.documentElement) return;
    const avail = this.host.clientWidth - (this.mini ? 0 : 32);
    const z = Math.max(0.2, Math.min(1, avail / PAGE_PX));
    doc.documentElement.style.zoom = this.mini ? avail / PAGE_PX : z;
    if (this.mini) doc.documentElement.style.overflow = 'hidden';
  }

  checkOverflow() {
    const pages = [...(this.doc?.querySelectorAll('.page') ?? [])];
    const over = [];
    pages.forEach((p, i) => {
      p.classList.remove('ps-overflow');
      if (p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2) {
        p.classList.add('ps-overflow');
        over.push(i + 1);
      }
    });
    return over;
  }

  scrollToPage(n) {
    this.doc?.querySelectorAll('.page')[n - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** 브라우저 인쇄 → "PDF로 저장" */
  print() {
    const doc = this.doc;
    const win = this.frame.contentWindow;
    if (!doc || !win) return;
    const zoom = doc.documentElement.style.zoom;
    const marked = [...doc.querySelectorAll('.ps-overflow')];
    doc.documentElement.style.zoom = '';
    marked.forEach((p) => p.classList.remove('ps-overflow'));
    win.focus();
    win.print();
    doc.documentElement.style.zoom = zoom;
    marked.forEach((p) => p.classList.add('ps-overflow'));
  }

  destroy() { this.seq++; this.ro?.disconnect(); this.frame.remove(); }
}
