# Portfolio Studio

템플릿을 고르고, 내용을 채우고, PDF로 완성하는 포트폴리오 · 이력서 제작 웹앱.
**빌드 과정이 없는 정적 사이트**라서 Vercel 같은 정적 호스팅에 그대로 올리면 됩니다. 서버 · 데이터베이스 · 회원가입이 필요 없습니다.

- **직군 무관 표준 형식** — 개발 · 디자인 · 마케팅 · 기획 누구나 같은 필드(경력 · 역량 · 프로젝트 · 성과 숫자…)로 작성
- **디자인 즉시 전환** — 같은 문서를 템플릿만 바꿔 보기 (표준 필드를 쓰는 템플릿끼리)
- **반복 항목 편집** — 경력 · 프로젝트 · 링크를 추가 · 삭제 · 순서 변경 · 복제, 프로젝트 수만큼 페이지가 늘어남
- **A4 실시간 미리보기 + 넘침 경고** — 내용이 페이지를 넘치면 해당 쪽을 알려 줌
- **PDF 저장** — 브라우저 인쇄 → "PDF로 저장" (글자가 선택되는 벡터 PDF), **HTML 파일 저장**(폰트 · 이미지 포함)
- **템플릿 만들기** — HTML/CSS 편집기 + 실시간 미리보기 + 필드 토큰 삽입 + 필드 자동 생성
- **템플릿 공유** — 링크 하나(템플릿을 압축해 URL `#`에 담음) 또는 `.json` 파일, 받은 사람은 미리보고 추가
- **개인정보 보호** — 문서 · 템플릿은 사용자의 브라우저(IndexedDB)에만 저장, 서버로 전송하지 않음
- **안전한 공유 템플릿** — 미리보기는 스크립트가 실행되지 않는 샌드박스 iframe + CSP

## 바로 실행

```bash
npm run dev          # = node scripts/serve.mjs → http://localhost:5173
```

의존성 설치가 필요 없습니다 (Node 20+). Node가 없다면 `python -m http.server 5173`도 됩니다.
ES 모듈을 쓰기 때문에 `index.html`을 파일로 직접 열면 동작하지 않습니다 — 로컬 서버로 여세요.

## Vercel 배포

이 폴더를 별도 저장소로 분리한 뒤:

1. Vercel → **Add New Project** → 저장소 선택
2. **Framework Preset: Other** · Build Command 비움 · Output Directory 비움(루트)
3. Deploy

모노레포에 둔 채로 배포한다면 **Root Directory**를 `portfolio-studio`로 지정하세요. CLI로는 이 폴더에서 `npx vercel --prod`.
`vercel.json`에 보안 헤더(CSP 등)와 폰트 캐시 설정이 들어 있습니다.

## 구조

```
index.html              앱 진입점
src/
  main.js               라우팅 · 화면 (홈 / 문서 편집 / 템플릿 편집 / 가져오기)
  engine.js             템플릿 엔진 (Mustache 부분집합 + 필드 타입 정규화) — 브라우저 · Node 공용
  form.js               필드 정의 → 편집 폼 (반복 목록 · 이미지 업로드 · 색)
  preview.js            A4 미리보기 (샌드박스 iframe · 화면 맞춤 · 넘침 검사 · 인쇄)
  store.js              IndexedDB 저장소 (실패 시 메모리)
  registry.js           내장 템플릿 · 스키마 · 샘플 불러오기
  share.js              공유 링크 압축/해제 · 템플릿/문서 파일 형식
  export.js             단독 HTML 내보내기 (폰트 · 이미지 인라인)
  ui.js · styles.css    UI 헬퍼 · 앱 스타일
schemas/portfolio.json  표준 포트폴리오 필드 (portfolio@1)
templates/              내장 템플릿 (index.json 순서대로 갤러리 표시)
  editorial-dark/       에디토리얼 다크 — 다크 표지 · 브라우저 프레임 · 프로젝트별 페이지
  bento-cards/          벤토 카드 — 둥근 카드 격자 · 파스텔 숫자 타일
  swiss-grid/           스위스 그리드 — 흰 바탕 · 큰 타이포 · 레일 그리드
  classic-resume/       클래식 이력서 — 흐르는 문서형 1~2쪽
  _starter/             "새 템플릿"의 시작 코드 (주석 포함)
samples/                직군별 샘플 문서 (가상 인물) + assets/ 일러스트
fonts/                  Pretendard · JetBrains Mono (SIL OFL 1.1) + fonts.css
docs/TEMPLATE_GUIDE.md  템플릿 제작 가이드 (문법 · 필드 타입 · 페이지 규칙 · 공유 형식)
scripts/                개발 서버 · 렌더 · 썸네일 · 샘플 일러스트 생성
tests/                  엔진 단위 테스트 + 모든 템플릿 × 샘플 렌더 검사
```

## 샘플 데이터

`samples/`의 네 명은 모두 **가상의 인물**이며 회사 · 수치 · 수상 내역도 가상입니다.
연락처는 예시용 도메인(`example.com`), 이미지는 `scripts/gen-sample-art.mjs`가 코드로 그린 SVG 일러스트입니다.

| 샘플 | 직군 | 기본 템플릿 |
|---|---|---|
| 한지우 | 백엔드 · 플랫폼 개발자 | 에디토리얼 다크 |
| 윤서아 | 프로덕트 디자이너 | 벤토 카드 |
| 최민혁 | 그로스 · 브랜드 마케터 | 스위스 그리드 |
| 강유나 | 프로덕트 매니저 | 클래식 이력서 |

## 스크립트

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 (포트 5173, `node scripts/serve.mjs 8080`처럼 변경 가능) |
| `npm test` | 엔진 테스트 + 모든 내장 템플릿 × 샘플 렌더링 검사 |
| `npm run thumbs` | 템플릿 썸네일 `templates/<id>/thumb.png` 재생성 (로컬 Chrome 필요, `CHROME_PATH`로 경로 지정) |
| `npm run render -- <템플릿> <샘플> out.html` | 템플릿 + 샘플 → 완성 HTML (QA용), `--all out/`은 전체 조합 |
| `npm run art` | 샘플 일러스트 SVG 재생성 |

## PDF 저장 안내

편집 화면의 **PDF로 저장** → 인쇄 창에서 대상 **"PDF로 저장"** 선택. 템플릿이 용지(A4) · 여백(0) · 배경색 출력을 지정하므로 기본 설정 그대로 저장하면 됩니다.
Chrome · Edge에서 가장 정확하고, Safari · Firefox도 지원합니다(일부 CSS `color-mix` · `:has()`는 최신 버전 필요).

## 데이터 저장 · 개인정보

- 문서 · 내 템플릿 · 업로드한 이미지는 **이 브라우저의 IndexedDB**에만 저장됩니다. 다른 기기로 옮기려면 문서 **더보기 → 문서 파일로 내보내기**(.json) 후 **파일 가져오기**.
- 브라우저 데이터를 지우면 함께 지워집니다. 중요한 문서는 파일로 백업해 두세요.
- 공유 링크의 템플릿은 URL의 `#` 뒤에 있어 서버 로그에도 남지 않습니다.

## 다음 단계 아이디어

- 공개 템플릿 갤러리 (Vercel KV · Blob 등 저장소 + 신고 · 검수)
- 계정 · 클라우드 동기화
- 서버 측 PDF 생성 (서버리스 Chromium)
- 다국어 UI · 영문 표준 필드 라벨

## 라이선스

- 앱 코드의 라이선스는 배포 전에 정해 `LICENSE` 파일로 추가하세요.
- 폰트: Pretendard · JetBrains Mono — SIL Open Font License 1.1 (`fonts/FONTS.md`)
