# Portfolio Studio

템플릿을 고르고, 내용을 채우고, PDF로 완성하는 포트폴리오 · 이력서 제작 웹앱.
**빌드 과정이 없는 정적 사이트**에 작은 Vercel 함수(`api/`) 하나를 더한 구조입니다. 로그인하지 않아도 그대로 쓸 수 있고(브라우저에 저장),
**카카오 로그인**을 켜면 문서를 내 계정에 저장해 여러 기기에서 이어서 쓰고 버전 기록을 남길 수 있습니다. npm 의존성은 없습니다.

- **직군 무관 표준 형식** — 개발 · 디자인 · 마케팅 · 기획 누구나 같은 필드(경력 · 역량 · 프로젝트 · 성과 숫자…)로 작성
- **디자인 즉시 전환** — 같은 문서를 템플릿만 바꿔 보기 (표준 필드를 쓰는 템플릿끼리)
- **반복 항목 편집** — 경력 · 프로젝트 · 링크를 추가 · 삭제 · 순서 변경 · 복제, 프로젝트 수만큼 페이지가 늘어남
- **A4 실시간 미리보기 + 넘침 경고** — 내용이 페이지를 넘치면 해당 쪽을 알려 줌
- **PDF 저장** — 브라우저 인쇄 → "PDF로 저장" (글자가 선택되는 벡터 PDF), **HTML 파일 저장**(폰트 · 이미지 포함)
- **템플릿 만들기** — HTML/CSS 편집기 + 실시간 미리보기 + 필드 토큰 삽입 + 필드 자동 생성
- **템플릿 공유** — 링크 하나(템플릿을 압축해 URL `#`에 담음) 또는 `.json` 파일, 받은 사람은 미리보고 추가
- **카카오 로그인 · 계정 저장** — 로그인하면 문서 · 내 템플릿 · 이미지가 계정에 자동 저장, 어느 기기에서든 이어서 작성
- **여러 문서 관리** — 포트폴리오 · 이력서를 여러 개 만들어 홈에서 관리 (복제 · 내보내기 · 삭제)
- **버전 기록** — 고칠 때마다 직전 상태가 자동 기록(10분 간격), 이름 붙여 저장, 미리보기 후 복원
- **내 문서에서 불러오기** — 예전에 쓴 경력 · 프로젝트를 새 디자인의 문서로 그대로 가져와 시작
- **로그인 전 문서 옮기기** — 로그인 전에 이 브라우저에서 만든 문서 · 템플릿을 계정으로 한 번에 이동
- **동시 편집 충돌 처리** — 다른 기기 · 탭에서 먼저 저장했으면 최신 불러오기 / 사본 저장 / 덮어쓰기 중 선택 (덮어쓴 내용도 버전 기록에 남음)
- **개인정보 보호** — 로그인하지 않으면 문서 · 템플릿은 브라우저(IndexedDB)에만 저장, 서버로 전송하지 않음
- **안전한 공유 템플릿** — 미리보기는 스크립트가 실행되지 않는 샌드박스 iframe + CSP

## 바로 실행

```bash
npm run dev          # = node scripts/serve.mjs → http://localhost:5173
```

의존성 설치가 필요 없습니다 (Node 20+). 개발 서버는 정적 파일과 `/api`(Vercel 함수와 같은 코드)를 함께 띄웁니다.

- 저장소 환경 변수가 없으면 계정 데이터를 `.data/dev-db.json`에 저장하고, 상단에 **개발용 로그인** 버튼이 나옵니다 — 카카오 앱 없이 계정 저장 · 버전 기록을 시험할 수 있습니다.
- 카카오 로그인까지 시험하려면 `.env.example`을 `.env`로 복사해 키를 넣고, 카카오 콘솔에 `http://localhost:5173/api/auth/kakao/callback`을 리다이렉트 URI로 등록하세요.
- Node가 없다면 `python -m http.server 5173`도 됩니다 (이때는 `/api`가 없어 로그인 버튼이 숨겨지고 브라우저 저장만 씁니다).

ES 모듈을 쓰기 때문에 `index.html`을 파일로 직접 열면 동작하지 않습니다 — 로컬 서버로 여세요.

## Vercel 배포

이 폴더를 별도 저장소로 분리한 뒤:

1. Vercel → **Add New Project** → 저장소 선택
2. **Framework Preset: Other** · Build Command 비움 · Output Directory 비움(루트)
3. Deploy

모노레포에 둔 채로 배포한다면 **Root Directory**를 `portfolio-studio`로 지정하세요. CLI로는 이 폴더에서 `npx vercel --prod`.
`vercel.json`에 보안 헤더(CSP 등), 폰트 캐시, `/api/*` → `api/index.js` 라우팅이 들어 있습니다.

환경 변수를 넣지 않고 배포하면 로그인 버튼 없이 "브라우저 저장" 모드로 동작합니다. 로그인을 켜려면 아래 설정을 하세요.

## 카카오 로그인 · 계정 저장 설정

### 1. 저장소 연결 (Upstash Redis)

Vercel 프로젝트 → **Storage** → **Upstash for Redis**(Marketplace) 생성 → 프로젝트에 연결.
`KV_REST_API_URL` · `KV_REST_API_TOKEN`(또는 `UPSTASH_REDIS_REST_URL` · `UPSTASH_REDIS_REST_TOKEN`)이 자동으로 들어갑니다. 무료 플랜으로 시작할 수 있습니다.

### 2. 카카오 앱 만들기 ([developers.kakao.com](https://developers.kakao.com))

1. **내 애플리케이션 → 애플리케이션 추가**
2. **[카카오 로그인]** 사용 설정을 켜기
3. **[카카오 로그인] > [동의항목]** — 닉네임 · 프로필 사진 (이메일 등 다른 항목은 쓰지 않습니다)
4. **[앱] > [플랫폼 키] > [REST API 키]** 에서
   - **리다이렉트 URI** 등록: `https://<배포 도메인>/api/auth/kakao/callback` (로컬은 `http://localhost:5173/api/auth/kakao/callback`)
   - **REST API 키**와 **클라이언트 시크릿** 확인 — 새로 만든 키는 클라이언트 시크릿이 기본으로 켜져 있어 반드시 함께 넣어야 합니다

> 콘솔 메뉴 위치는 2025년 개편 기준입니다. 리다이렉트 URI는 로그인에 쓰는 **바로 그 REST API 키 아래**에 등록해야 하며, 주소가 한 글자라도 다르면 `KOE006` 오류가 납니다.
> 미리보기 배포(`*.vercel.app`의 임시 주소)마다 주소가 달라지므로, 로그인 시험은 고정 도메인이나 로컬에서 하세요.

### 3. 환경 변수 (Vercel → Settings → Environment Variables)

| 이름 | 필수 | 설명 |
|---|---|---|
| `KAKAO_REST_API_KEY` | ✔ | REST API 키 |
| `KAKAO_CLIENT_SECRET` | ✔* | 클라이언트 시크릿 (*콘솔에서 껐다면 생략) |
| `SESSION_SECRET` | ✔ | 로그인 쿠키 서명 키, 32자 이상 — `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `KV_REST_API_URL` · `KV_REST_API_TOKEN` | ✔ | 1단계에서 자동 설정 |
| `KAKAO_REDIRECT_URI` | | 기본값 `<접속 주소>/api/auth/kakao/callback`. 프록시 · 여러 도메인 환경에서 고정할 때 |
| `KAKAO_ADMIN_KEY` | | 어드민 키. 넣으면 회원 탈퇴 시 카카오 앱 연결 끊기까지 처리 |

설정 후 **Redeploy** 하면 홈 상단과 안내 카드에 **카카오 로그인** 버튼이 나타납니다.
설정이 하나라도 빠지면 버튼이 숨겨지고(`/api/auth/me`의 `providers.kakao: false`), 서버 로그에 원인이 남습니다.

### 동작 방식

- **로그인**: 카카오 인가 코드 흐름(REST API). `state`는 서명된 단기 쿠키로 검증하고, 카카오 액세스 토큰은 사용자 정보 조회에만 쓰고 저장하지 않습니다. 로그인 상태는 HMAC 서명된 HttpOnly 쿠키(30일, 쓰면 자동 연장)로 유지합니다.
- **저장**: 문서는 1초 간격으로 자동 저장되고, `rev` 번호로 다른 기기 · 탭과의 충돌을 감지합니다. 이미지(data URL)는 SHA-256 해시로 따로 저장해 문서 JSON을 작게 유지하고, 같은 이미지는 한 번만 올라갑니다.
- **버전 기록**: 마지막 기록 후 10분이 지나 저장하면 직전 상태를 자동 기록, "지금 상태 저장"으로 이름 붙여 저장. 문서마다 최근 30개(오래된 자동 기록부터 정리, 직접 저장한 버전은 최대한 보존).
- **보안**: 쓰기 요청은 앱 전용 헤더 + `Origin` 확인(CSRF 방지), 로그인 후 돌아갈 주소는 앱 안의 화면만 허용, 사용자별 데이터 격리, 크기 제한(문서 1.5MB · 이미지 4MB · 템플릿 600KB · 문서 100개 · 템플릿 50개).
- **로그인 만료**: 편집 중 세션이 끝나면 지금 내용을 이 브라우저에 "복구본"으로 저장하고 계속 편집할 수 있게 합니다.

| API | 설명 |
|---|---|
| `GET /api/auth/me` | 현재 사용자 · 쓸 수 있는 로그인 방식 |
| `GET /api/auth/kakao` → `/api/auth/kakao/callback` | 카카오 로그인 |
| `POST /api/auth/logout` · `DELETE /api/account` | 로그아웃 · 회원 탈퇴(계정 데이터 전부 삭제) |
| `GET /api/docs` · `GET` `PUT` `DELETE /api/docs/:id` | 문서 목록 · 읽기 · 저장(`baseRev` 충돌 검사) · 삭제 |
| `GET` `POST /api/docs/:id/versions` · `GET …/:vid` · `POST …/:vid/restore` | 버전 기록 |
| `GET /api/templates` · `PUT` `DELETE /api/templates/:id` | 내 템플릿 |
| `POST /api/assets/check` · `GET` `PUT /api/assets/:hash` | 이미지 |

## 구조

```
index.html              앱 진입점
api/
  index.js              Vercel 함수 진입점 (/api/* 전부)
  _lib/router.js        API 라우팅 · 문서 · 버전 기록 · 템플릿 · 이미지 · 회원 탈퇴
  _lib/kakao.js         카카오 로그인 (인가 코드 → 토큰 → 사용자 정보 · 연결 끊기)
  _lib/session.js       서명 쿠키 세션
  _lib/db.js            Upstash Redis REST 클라이언트 (로컬은 파일 DB)
  _lib/http.js          응답 · 본문 헬퍼
src/
  main.js               라우팅 · 화면 (홈 / 문서 편집 · 버전 기록 / 템플릿 편집 / 가져오기)
  cloud.js              로그인 세션 · 계정 API 호출 · 이미지 해시 업로드
  repo.js               저장 위치 선택 (로그인: 내 계정 / 아니면: 이 브라우저) · 계정으로 옮기기
  engine.js             템플릿 엔진 (Mustache 부분집합 + 필드 타입 정규화) — 브라우저 · Node 공용
  form.js               필드 정의 → 편집 폼 (반복 목록 · 이미지 업로드 · 색)
  preview.js            A4 미리보기 (샌드박스 iframe · 화면 맞춤 · 넘침 검사 · 인쇄)
  store.js              IndexedDB 저장소 (실패 시 메모리) — 로그인하지 않았을 때
  registry.js           내장 템플릿 · 스키마 · 샘플 · 내 템플릿 불러오기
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
scripts/                개발 서버(정적 + /api) · 렌더 · 썸네일 · 샘플 일러스트 생성
tests/                  엔진 단위 테스트 + 모든 템플릿 × 샘플 렌더 검사 + API 테스트(로그인 · 문서 · 버전 · 이미지 · 탈퇴)
.env.example            환경 변수 목록 (복사해서 .env)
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
| `npm run dev` | 개발 서버 + API (포트 5173, `node scripts/serve.mjs 8080`처럼 변경 가능) |
| `npm test` | 엔진 테스트 + 모든 내장 템플릿 × 샘플 렌더링 검사 + API 테스트 |
| `npm run thumbs` | 템플릿 썸네일 `templates/<id>/thumb.png` 재생성 (로컬 Chrome 필요, `CHROME_PATH`로 경로 지정) |
| `npm run render -- <템플릿> <샘플> out.html` | 템플릿 + 샘플 → 완성 HTML (QA용), `--all out/`은 전체 조합 |
| `npm run art` | 샘플 일러스트 SVG 재생성 |

## PDF 저장 안내

편집 화면의 **PDF로 저장** → 인쇄 창에서 대상 **"PDF로 저장"** 선택. 템플릿이 용지(A4) · 여백(0) · 배경색 출력을 지정하므로 기본 설정 그대로 저장하면 됩니다.
Chrome · Edge에서 가장 정확하고, Safari · Firefox도 지원합니다(일부 CSS `color-mix` · `:has()`는 최신 버전 필요).

## 데이터 저장 · 개인정보

- **로그인하지 않으면** 문서 · 내 템플릿 · 업로드한 이미지는 **이 브라우저의 IndexedDB**에만 저장되고 서버로 전송되지 않습니다. 브라우저 데이터를 지우면 함께 지워지니 중요한 문서는 파일로 백업해 두세요.
- **카카오로 로그인하면** 문서 · 내 템플릿 · 이미지 · 버전 기록이 서버 저장소(Upstash Redis)에 저장됩니다. 카카오에서 받는 정보는 **회원번호 · 닉네임 · 프로필 사진 주소**뿐이며, 카카오 액세스 토큰은 저장하지 않습니다.
- 계정 문서는 이 브라우저에 사본을 남기지 않으므로, 공용 PC에서는 로그아웃하면 화면에서 사라집니다.
- **회원 탈퇴**(홈 → 계정 메뉴)는 계정에 저장된 모든 데이터를 즉시 삭제합니다. 로그인 전에 만든 이 브라우저의 문서는 그대로 남습니다.
- 운영 전에 개인정보 처리방침에 수집 항목(카카오 회원번호 · 닉네임 · 프로필 사진, 사용자가 작성한 문서)과 보관 · 삭제 방법을 적어 두세요.
- 공유 링크의 템플릿은 URL의 `#` 뒤에 있어 서버 로그에도 남지 않습니다.

## 다음 단계 아이디어

- 공개 템플릿 갤러리 (계정 저장소 재사용 + 신고 · 검수)
- 다른 로그인 방식 추가 (네이버 · Google — `api/_lib/kakao.js`와 같은 형태로)
- 계정 이미지 정리 (문서 · 버전에서 더 이상 쓰지 않는 이미지 삭제)
- 서버 측 PDF 생성 (서버리스 Chromium)
- 다국어 UI · 영문 표준 필드 라벨

## 라이선스

- 앱 코드의 라이선스는 배포 전에 정해 `LICENSE` 파일로 추가하세요.
- 폰트: Pretendard · JetBrains Mono — SIL Open Font License 1.1 (`fonts/FONTS.md`)
