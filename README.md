# 수리의 운세노트 Web

정적 HTML/CSS/JS로 만든 웹 MVP입니다. Android 앱 DB와 섞이지 않도록 Supabase에는 `web_users`, `web_fortune_books`, `web_sessions` 테이블을 따로 씁니다.

## 포함된 기능

- 카카오 웹 로그인
- Supabase Edge Function 기반 카카오 토큰 검증
- 사용자별 웹 전용 책자 DB 저장/조회/삭제
- 생년월일 기반 오늘의 핵심수와 분야별 운세
- 프리미엄 상담소형 책자 생성
- 책자 리더와 글자 크기 저장

## 실행

```powershell
python -m http.server 8787
```

브라우저에서 `http://localhost:8787/web/`를 엽니다.

## 로컬 설정

`web/config.example.js`를 참고해서 git에 올리지 않는 `web/config.local.js`를 만듭니다.

```js
window.UNUM_WEB_CONFIG = {
  SUPABASE_URL: "https://프로젝트.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_...",
  KAKAO_JS_KEY: "카카오 JavaScript 키"
};
```

Kakao Developers에는 Web 플랫폼 도메인으로 `http://localhost:8787`를 등록해야 로컬 로그인이 됩니다.

## Supabase

웹 전용 DB 스키마와 Edge Function은 `supabase/` 폴더에 포함되어 있습니다.

- `supabase/migrations/20260616133000_create_web_user_book_tables.sql`
- `supabase/functions/web-kakao-session/index.ts`
