// Vercel 함수 진입점 — vercel.json 이 /api/* 요청을 모두 여기로 보냅니다.
// 실제 처리는 api/_lib/router.js (밑줄로 시작하는 폴더는 별도 함수로 배포되지 않습니다).
import { handle } from './_lib/router.js';

export default { fetch: handle };
