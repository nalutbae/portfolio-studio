# 템플릿 만들기 가이드

Portfolio Studio의 템플릿은 **HTML 파일 하나**입니다. `{{토큰}}` 자리에 사용자가 입력한 값이 들어가고, CSS로 A4 페이지 디자인을 만듭니다.
앱의 **템플릿 만들기** 화면에서 코드를 고치면 오른쪽 미리보기가 바로 바뀌고, 완성한 템플릿은 링크나 파일로 공유할 수 있습니다.

---

## 1. 가장 빠른 시작

1. 홈 → 마음에 드는 템플릿의 **복제해서 수정** (또는 **+ 새 템플릿**으로 스타터에서 시작)
2. **HTML** 탭에서 CSS · 마크업 수정 — 450ms 뒤 미리보기에 반영
3. **필드** 탭에서 토큰을 눌러 커서 위치에 넣기
4. **저장** → 내 템플릿에 추가됨 → **공유 ▾ → 공유 링크 복사**

미리보기 위의 노란 막대는 **내용이 넘친 페이지**, 빨간 막대는 **문법 오류**(줄 번호 포함)를 알려 줍니다.

---

## 2. 필드: 표준 vs 직접 정의

| | 표준 포트폴리오 필드 (`portfolio@1`) | 직접 정의 (`custom`) |
|---|---|---|
| 언제 | 포트폴리오 · 이력서 디자인 | 청첩장, 명함, 강의 소개 등 다른 문서 |
| 장점 | 기존 문서를 **디자인만 바꿔** 볼 수 있음 · 샘플 4종으로 미리보기 | 필드를 자유롭게 |
| 필드 정의 | `schemas/portfolio.json` | 템플릿 안의 `fields` 배열 (HTML 토큰으로 자동 생성 가능) |

### 표준 필드 (portfolio@1) 요약

| 그룹 | 키 |
|---|---|
| 기본 정보 | `name` `name_en` `role` `headline`(richtext) `tagline`(richtext) `avatar`(image) `doc_label` `accent`(color) |
| 연락처 | `email` `phone` `website`(url) `location` · `links[]` → `label` `url` |
| 소개 | `about_title` `about`(richtext) · `stats[]` → `value` `label` |
| 경력 | `experience[]` → `period` `company` `role` `summary`(richtext) |
| 역량 | `skills[]` → `title` `items`(lines) |
| 프로젝트 | `projects[]` → `title` `subtitle` `category` `period` `role` `image` `url` `summary` `description`(richtext) `metrics[]`(→ `value` `label`) `highlights`(lines) `tags`(tags) |
| 학력 · 수상 | `education[]` → `period` `title` `detail` |
| 마무리 | `values[]` → `title` `detail` · `closing_title` `closing_message`(richtext) `copyright` |

`[]`는 반복 목록입니다. 모든 값은 비어 있을 수 있으니 `{{#key}}…{{/key}}`로 감싸 두면 안전합니다.

---

## 3. 문법

| 문법 | 뜻 |
|---|---|
| `{{name}}` | 값 출력 (HTML 이스케이프됨) |
| `{{accent\|#2563eb}}` | 값이 비면 `|` 뒤 기본값 |
| `{{{raw}}}` · `{{&raw}}` | 이스케이프 없이 출력 (`html` 타입 필드에만 권장) |
| `{{#projects}} … {{/projects}}` | 목록이면 항목마다 반복 |
| `{{#avatar}} … {{/avatar}}` | 값이 있을 때만 한 번 출력 |
| `{{^projects}} … {{/projects}}` | 비었을 때만 출력 |
| `{{.}}` | 반복 중인 현재 값 (`lines` · `tags`) |
| `{{@num}}` `{{@number}}` `{{@index}}` | 반복 번호 `01` · `1` · `0` |
| `{{@first}}` `{{@last}}` `{{@odd}}` `{{@even}}` `{{@count}}` | 반복 위치 (섹션으로 사용: `{{#@first}}…{{/@first}}`) |
| `{{! 주석 }}` | 출력되지 않음 |

반복 안에서는 항목의 값이 먼저 보이고, 없는 키는 바깥(문서 전체)에서 찾습니다. 예: `{{#projects}}{{name}}{{/projects}}`의 `name`은 문서의 이름.

### 자주 쓰는 패턴

```html
<!-- 목록이 있을 때만 감싸는 태그 출력 -->
{{#stats}}{{#@first}}<div class="stats">{{/@first}}
  <div><b>{{value}}</b><span>{{label}}</span></div>
{{#@last}}</div>{{/@last}}{{/stats}}

<!-- 한 줄에 하나씩(lines) / 쉼표(tags) -->
<ul>{{#highlights}}<li>{{.}}</li>{{/highlights}}</ul>
{{#tags}}<span class="chip">{{.}}</span>{{/tags}}

<!-- URL: 링크에는 원래 값, 표시는 _label (https:// 없는 값) -->
{{#website}}<a href="{{website}}">{{website_label}}</a>{{/website}}

<!-- 프로젝트마다 한 페이지 -->
{{#projects}}<section class="page"> … <span>{{@num}}</span> {{title}} … </section>{{/projects}}
```

---

## 4. 필드 타입

| 타입 | 편집기 입력 | 템플릿에 들어가는 값 |
|---|---|---|
| `text` | 한 줄 입력 | 문자열 |
| `richtext` | 여러 줄 | 이스케이프 + 줄바꿈 → `<br>` + `**굵게**` → `<strong>` |
| `lines` | 여러 줄 | 줄 단위 목록 → `{{#key}}{{.}}{{/key}}` |
| `tags` | 한 줄 (쉼표 구분) | 목록 → `{{#key}}{{.}}{{/key}}` |
| `url` | URL | 원래 값 + `key_label`(표시용) |
| `image` | 업로드 (큰 사진은 1800px로 축소) | data URL 또는 경로 |
| `color` | 색 선택 | `#rrggbb` 또는 빈 값 → `{{accent|기본색}}` 패턴과 함께 |
| `html` | 코드 입력 | 이스케이프 없이 그대로 |
| `list` | 반복 카드 (추가 · 삭제 · 순서 · 복제) | 객체 목록, 하위 `fields` 정의 |

직접 정의 필드 예:

```json
[
  { "key": "title", "label": "제목", "type": "text", "default": "제목을 입력하세요" },
  { "key": "items", "label": "항목", "type": "list", "max": 6, "itemLabel": "name", "fields": [
    { "key": "name", "label": "이름", "type": "text" },
    { "key": "detail", "label": "설명", "type": "richtext", "hint": "2~3문장" }
  ] }
]
```

속성: `key` `label` `type` (필수) · `default` `placeholder` `hint` · 목록은 `fields` `max` `itemLabel`(카드 제목에 쓸 하위 키).

---

## 5. 페이지 규칙

**고정 페이지형** (기본 — 포트폴리오)

```css
@page { size: A4; margin: 0; }
.page { width: 210mm; height: 297mm; overflow: hidden; position: relative; break-after: page; }
.page:last-child { break-after: auto; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
```

- A4 한 장 = `<section class="page">`. 편집기는 `.page`의 내용이 넘치면 빨간 테두리와 경고를 보여 줍니다.
- 여백은 `@page`가 아니라 `.page` 안의 padding이나 절대 위치로 만드세요.
- 페이지 번호: `body { counter-reset: pg } .page { counter-increment: pg } .pn::before { content: counter(pg, decimal-leading-zero) }`

**흐르는 문서형** (이력서처럼 길이가 자유로운 문서) — 정보 탭에서 레이아웃을 "흐르는 문서"로

```css
@page { size: A4; margin: 15mm 16mm; }
@media screen { .sheet { width: 210mm; min-height: 297mm; padding: 15mm 16mm; margin: 0 auto; background: #fff; } }
.entry { break-inside: avoid; }
```

화면용 그림자 · 간격은 편집기가 자동으로 넣습니다(`@media screen`에서만). 

---

## 6. 폰트 · 색 · 이미지

- 기본 폰트: `<link rel="stylesheet" href="fonts/fonts.css">` → `"Pretendard"`, `"JetBrains Mono"` (각 5가지 굵기)
- 웹 폰트를 더 쓰려면 Google Fonts 같은 `https://` 스타일시트를 `<link>`로 넣을 수 있습니다 (인쇄 전에 로드되도록 굵기를 필요한 만큼만).
- 강조 색: `--accent: {{accent|#2563eb}};` 처럼 기본색을 두고, `color-mix(in srgb, var(--accent) 12%, #fff)`로 연한 색을 만들면 사용자가 색만 바꿔도 전체 톤이 맞춰집니다.
- 이미지는 `object-fit: cover`와 고정 높이를 함께 쓰면 어떤 비율의 사진이 와도 레이아웃이 깨지지 않습니다. 아바타는 배경 없는 PNG가 많으니 `object-fit: contain`을 권장합니다.
- 값이 없을 때를 대비해 `{{#image}}…{{/image}}`로 감싸세요.

---

## 7. 보안 · 제한

- 미리보기는 **스크립트가 실행되지 않는 샌드박스 iframe**에서 그려지고, 내보낸 HTML에도 `script-src 'none'` CSP가 들어갑니다. `<script>` · `onclick` 같은 코드는 동작하지 않으니 **CSS만으로** 디자인하세요.
- 템플릿에서 외부로 데이터를 보내는 요청(`fetch`, 폼 전송)은 막혀 있습니다. 외부 이미지 · 스타일시트(`https://`)는 불러올 수 있습니다.

---

## 8. 공유 형식

- **공유 링크**: `https://<배포 주소>/#/import?t=<압축된 템플릿>` — 템플릿 전체가 `#` 뒤에 들어 있어 서버에 저장되지 않습니다. 길이가 긴 템플릿(약 30,000자 이상)은 파일 공유를 권장합니다.
- **파일** (`*.template.json`):

```json
{
  "format": "portfolio-studio/template@1",
  "template": {
    "name": "템플릿 이름", "description": "…", "author": "…", "version": "1.0.0",
    "tags": ["다크"], "schema": "portfolio@1", "accent": "#2563eb", "layout": "flow",
    "fields": [ … ],          // schema가 custom일 때만
    "html": "<!DOCTYPE html>…"
  }
}
```

홈의 **파일 가져오기**로 템플릿 파일과 문서 파일(`*.portfolio.json`) 모두 가져올 수 있습니다.

---

## 9. 내장 템플릿으로 추가하기 (저장소 기여)

1. `templates/<id>/template.html` 작성, `templates/<id>/template.json` 작성
   ```json
   { "id": "<id>", "name": "이름", "description": "…", "author": "…", "version": "1.0.0",
     "schema": "portfolio@1", "tags": ["…"], "accent": "#2563eb", "showcase": "designer", "html": "template.html" }
   ```
   `showcase`: 썸네일에 쓸 샘플 (`developer` · `designer` · `marketer` · `pm`), `layout: "flow"`: 흐르는 문서형
2. `templates/index.json`의 `templates` 배열에 `<id>` 추가 (갤러리 순서)
3. `npm test` — 모든 샘플로 렌더링해 문법 오류 · 남은 토큰을 검사
4. `npm run thumbs` — 썸네일 `thumb.png` 생성 (로컬 Chrome 필요)
5. 샘플 4종 모두로 넘치는 페이지가 없는지 확인 (`node scripts/render.mjs <id> <sample> out.html` 후 브라우저에서 인쇄 미리보기)

### 체크리스트

- [ ] 모든 값이 비어 있어도 레이아웃이 깨지지 않는다 (빈 문서로 시작해 보기)
- [ ] 이름이 길거나(영문 20자) 프로젝트 제목이 두 줄이어도 넘치지 않는다
- [ ] 프로젝트 1개 / 8개 모두 자연스럽다
- [ ] 강조 색을 바꿔도 대비가 충분하다
- [ ] 인쇄 미리보기에서 배경색이 나온다 (`print-color-adjust: exact`)
