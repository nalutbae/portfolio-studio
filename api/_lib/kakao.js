// 카카오 로그인 (REST API 방식 · 인가 코드 흐름)
// https://developers.kakao.com/docs/latest/ko/kakaologin/rest-api
const AUTH = 'https://kauth.kakao.com';
const API = 'https://kapi.kakao.com';

export const configured = () => Boolean(process.env.KAKAO_REST_API_KEY);

/** 카카오 콘솔 [앱] > [플랫폼 키] > [REST API 키] 에 등록한 리다이렉트 URI와 정확히 같아야 합니다 */
export const redirectURI = (origin) => process.env.KAKAO_REDIRECT_URI || `${origin}/api/auth/kakao/callback`;

export function authorizeURL({ redirectUri, state }) {
  const params = new URLSearchParams({ response_type: 'code', client_id: process.env.KAKAO_REST_API_KEY, redirect_uri: redirectUri, state });
  return `${AUTH}/oauth/authorize?${params}`;
}

/** 인가 코드 → 액세스 토큰 (토큰은 사용자 정보 조회에만 쓰고 저장하지 않습니다) */
export async function exchangeCode({ code, redirectUri }) {
  const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: process.env.KAKAO_REST_API_KEY, redirect_uri: redirectUri, code });
  // 클라이언트 시크릿: 새로 만든 REST API 키는 기본으로 켜져 있어 반드시 보내야 합니다
  if (process.env.KAKAO_CLIENT_SECRET) body.set('client_secret', process.env.KAKAO_CLIENT_SECRET);
  const res = await fetch(`${AUTH}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`카카오 토큰 발급 실패 (${res.status} ${data.error_code ?? data.error ?? ''}): ${data.error_description ?? ''}`);
  }
  return data.access_token;
}

/** 액세스 토큰 → { id, nickname, image } (닉네임 · 프로필 사진 동의항목) */
export async function fetchProfile(accessToken) {
  const res = await fetch(`${API}/v2/user/me?secure_resource=true`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.id == null) throw new Error(`카카오 사용자 정보 조회 실패 (${res.status} ${data.code ?? ''}): ${data.msg ?? ''}`);
  const p = data.kakao_account?.profile ?? {};
  const image = p.is_default_image ? '' : (p.thumbnail_image_url || p.profile_image_url || data.properties?.thumbnail_image || '');
  return { id: String(data.id), nickname: p.nickname || data.properties?.nickname || '', image };
}

/** 회원 탈퇴 시 앱 연결 끊기 — KAKAO_ADMIN_KEY가 있을 때만 */
export async function unlink(kakaoId) {
  const key = process.env.KAKAO_ADMIN_KEY;
  if (!key) return false;
  const res = await fetch(`${API}/v1/user/unlink`, {
    method: 'POST',
    headers: { Authorization: `KakaoAK ${key}`, 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams({ target_id_type: 'user_id', target_id: kakaoId }),
  });
  if (!res.ok) throw new Error(`카카오 연결 끊기 실패 (${res.status})`);
  return true;
}
