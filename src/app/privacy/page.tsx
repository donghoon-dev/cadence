import Link from "next/link";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-md px-5 pt-8 pb-28">
      <p className="text-xs font-medium tracking-wide text-muted uppercase">
        Cadence · 개인정보 보호
      </p>
      <h1 className="mt-1 text-xl font-semibold tracking-tight">
        개인정보 처리방침
      </h1>
      <p className="mt-1 text-xs text-muted">시행일: 2026년 11월 30일</p>

      <div className="mt-6 space-y-5 text-sm leading-relaxed text-foreground">
        <section>
          <h2 className="font-semibold">1. 수집하는 정보</h2>
          <p className="mt-1 text-muted">
            Cadence는 Google 로그인을 통한 계정 식별 정보(이메일, 고유 사용자 ID)와
            사용자가 직접 입력한 운동 기록(근력 세트, 러닝 기록, 목표 및 주간
            시간표 설정)만 저장합니다.
          </p>
        </section>

        <section>
          <h2 className="font-semibold">2. 민감 의료정보 비수집 원칙</h2>
          <p className="mt-1 text-muted">
            건강검진 결과, 혈액 수치, 혈압, 내시경, 예방접종, 체성분(인바디) 등
            민감한 의료·건강검진 개인정보는 일체 수집하거나 클라우드에 저장하지
            않습니다.
          </p>
        </section>

        <section>
          <h2 className="font-semibold">3. 데이터 격리 및 보관</h2>
          <p className="mt-1 text-muted">
            모든 운동 기록은 Supabase(서울 리전) 데이터베이스의 행 수준 보안(Row
            Level Security) 정책으로 본인 계정에서만 조회·수정할 수 있습니다.
          </p>
        </section>

        <section>
          <h2 className="font-semibold">4. 운동 데이터 즉시 삭제</h2>
          <p className="mt-1 text-muted">
            앱 내 기록 탭 하단의 데이터 삭제 기능을 실행하면 본인 계정에 저장된
            모든 Cadence 운동 데이터(근력·러닝 기록, 최고 기록, 루틴 설정)가 즉시
            영구 삭제되고 로그아웃됩니다.
          </p>
        </section>
      </div>

      <div className="mt-8">
        <Link
          href="/today"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-border bg-surface px-4 text-xs font-medium"
        >
          돌아가기
        </Link>
      </div>
    </div>
  );
}
