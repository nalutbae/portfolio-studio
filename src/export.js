// 내보내기 — 완성 HTML을 다른 곳에서도 그대로 열리도록 폰트 · 이미지를 data URI로 넣습니다.

const isRelative = (u) => u && !/^(data:|blob:|https?:|mailto:|#|\/\/)/i.test(u);

async function toDataURI(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function inlineCssUrls(css, baseURL) {
  const urls = [...new Set([...css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map((m) => m[2]).filter(isRelative))];
  const map = {};
  await Promise.all(urls.map(async (u) => { try { map[u] = await toDataURI(new URL(u, baseURL)); } catch { /* 그대로 둠 */ } }));
  return css.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, u) => (map[u] ? `url("${map[u]}")` : m));
}

/** 렌더된 HTML → 단독으로 열리는 HTML (외부 파일 없이) */
export async function standaloneHTML(html, base = location.href) {
  let out = html;
  // <link rel="stylesheet" href="상대경로"> → <style>
  const links = [...out.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)];
  for (const m of links) {
    const href = m[0].match(/href=["']([^"']+)["']/i)?.[1];
    if (!isRelative(href)) continue;
    try {
      const url = new URL(href, base);
      const css = await (await fetch(url)).text();
      out = out.replace(m[0], `<style>${await inlineCssUrls(css, url)}</style>`);
    } catch { /* 링크 유지 */ }
  }
  // <img src="상대경로">
  const srcs = [...new Set([...out.matchAll(/\ssrc=["']([^"']+)["']/gi)].map((m) => m[1]).filter(isRelative))];
  for (const s of srcs) {
    try { const d = await toDataURI(new URL(s, base)); out = out.split(`src="${s}"`).join(`src="${d}"`); } catch { /* 유지 */ }
  }
  // 인라인 <style> 안의 url(상대경로)
  const styles = [...out.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  for (const m of styles) {
    if (!/url\(/.test(m[1])) continue;
    out = out.replace(m[1], await inlineCssUrls(m[1], base));
  }
  return out;
}

/** 새 탭에서 열기용 (상대경로가 풀리도록 base 추가) */
export function withBase(html, base = `${location.origin}${location.pathname}`) {
  return html.replace(/<head([^>]*)>/i, `<head$1><base href="${base}">`);
}
