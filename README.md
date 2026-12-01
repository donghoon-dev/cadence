# Cadence (`cadence`)

매일·매주 내 호흡에 맞춰 일정한 리듬으로 이어가는 **근력·코어 및 러닝 루틴 모바일 PWA**.

- 선호하는 주간 요일과 현재 수준에 맞춰 시작 단계와 러닝 훈련 페이스를 1분 만에 세팅하고, 당일 컨디션에 따라 오늘 할 일을 바꾸거나 요일을 맞바꿀 수 있습니다.
- 횟수를 끝없이 늘리는 대신, 기준을 채우면 **다음 난이도 동작(입문 보조 단계부터 중량·한쪽 동작까지)** 으로 한 단계씩 올라갑니다.
- 건강검진·혈액 수치·체성분 등 민감한 의료정보는 일체 수집·저장하지 않고 운동 데이터(근력·러닝)만 계정별로 격리 보관합니다.

## 배포 및 저장소

- **Production**: https://cadence-coral-eta.vercel.app
- **GitHub**: https://github.com/donghoon-dev/cadence

## 문서 안내

작업 재개 시 **[docs/status.md](docs/status.md)**부터 읽습니다. 전체 문서 지도는 **[docs/README.md](docs/README.md)**, AI 작업 규칙은 **[AGENTS.md](AGENTS.md)**에 있습니다.

## 기술 스택

- **App**: Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Zod · Vitest
- **Backend & Auth**: Supabase Postgres (`cadence` 스키마 격리 + Owner-only RLS) · Supabase Auth (Google OAuth)
- **Deploy**: Vercel (`icn1` Seoul) · Mobile-first PWA
