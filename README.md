# Cadence (`cadence`)

매일 한 운동의 개수·거리·시간만 가볍게 쌓고 직전 대비 증감을 확인하는 **4대 운동(`팔굽혀펴기 · 스쿼트 · 풀업 · 달리기`) 모바일 PWA**.

- 복잡한 요일 시간표·단계 설정·온보딩 없이 앱을 열자마자 오늘 한 운동을 탭해 누적 기록합니다.
- 원할 때만 켜는 종목별 운동 타이머(화면 꺼짐 방지)·시간 직접 입력과 세트 휴식 카운트다운을 지원합니다.
- 직전 같은 종목을 했던 날 대비 증감(`+개수`, `+km`, `페이스 변화`)과 이번 주 누적 비교·최근 10회 추이 막대를 한눈에 보여줍니다.
- 건강검진·혈액 수치·체성분 등 민감한 의료정보는 일체 수집·저장하지 않고 운동 데이터만 계정별로 안전하게 격리 보관합니다.

## 배포 및 저장소

- **Production**: https://cadence-coral-eta.vercel.app
- **GitHub**: https://github.com/donghoon-dev/cadence

## 문서 안내

작업 재개 시 **[docs/status.md](docs/status.md)**부터 읽습니다. 전체 문서 지도는 **[docs/README.md](docs/README.md)**, AI 작업 규칙은 **[AGENTS.md](AGENTS.md)**에 있습니다.

## 기술 스택

- **App**: Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Zod · Vitest
- **Backend & Auth**: Supabase Postgres (`cadence` 스키마 격리 + Owner-only RLS) · Supabase Auth (Google OAuth)
- **Deploy**: Vercel (`icn1` Seoul) · Mobile-first PWA
