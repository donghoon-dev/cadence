# Cadence (`cadence`)

매일·매주 무리하지 않고 일정한 리듬으로 이어가는 **맨몸 근력·코어 + 달리기 루틴 모바일 PWA**.

- 오늘 해야 할 세트가 체크리스트로 바로 열리고, 엄지 탭 한 번으로 세트 완료 + 휴식/버티기 타이머가 작동합니다.
- 횟수를 끝없이 늘리는 대신, 기준을 채우면 **다음 난이도 동작(Variation)**으로 한 칸씩 올라갑니다.
- 민감 의료정보(건강검진·혈액수치·인바디 등)는 클라우드에 올리지 않고 로컬 아카이브에 분리 보관합니다.

## 배포 및 저장소

- **Production**: https://cadence-coral-eta.vercel.app
- **GitHub**: https://github.com/donghoon-dev/cadence

## 문서 안내

작업 재개 시 **[docs/status.md](docs/status.md)**부터 읽습니다. 전체 문서 지도는 **[docs/README.md](docs/README.md)**, AI 작업 규칙은 **[AGENTS.md](AGENTS.md)**에 있습니다.

## 기술 스택

- **App**: Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Zod · Vitest
- **Backend & Auth**: Supabase Postgres (Owner-only RLS) · Supabase Auth (Google OAuth)
- **Deploy**: Vercel (`icn1` Seoul) · Mobile-first PWA
